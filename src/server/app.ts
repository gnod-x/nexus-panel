import Fastify, { FastifyError, FastifyInstance, FastifyRequest } from 'fastify';
import cookie from '@fastify/cookie';
import { z } from 'zod';
import { authEmail, authLoginIdentity, configuredLoginUsername } from './auth-input.js';
import { Store } from './db.js';
import { hashPassword, randomToken, tokenHash, validateTargetUrl, verifyPassword } from './security.js';
import { probeHealth } from './health.js';
import { Role } from './types.js';
import { registerTaskRoutes } from './tasks.js';
import { registerIntegrationRoutes } from './integrations.js';
import { HOME_FONT_IDS } from '../shared/home-fonts.js';
import { AppSettings } from './settings.js';
import fs from 'node:fs';
import path from 'node:path';

const group = z.object({
  name: z.string().trim().min(1).max(80),
  slug: z.string().regex(/^[a-z0-9-]+$/),
  color: z.string().regex(/^#[0-9a-f]{6}$/i).optional(),
});
const groupCreate = group.extend({
  sortOrder: z.number().int().min(0).max(100000).optional(),
});
const optionalTarget = z.string().url().nullable().optional();
const serviceFields = {
  groupId: z.number().int().positive().nullable().optional(),
  name: z.string().trim().min(1).max(100),
  slug: z.string().regex(/^[a-z0-9-]+$/),
  description: z.string().max(500).optional(),
  url: optionalTarget,
  publicUrl: optionalTarget,
  internalUrl: optionalTarget,
  healthUrl: z.string().url().nullable().optional(),
  icon: z.string().max(500).nullable().optional(),
  tags: z.array(z.string().max(40)).max(20).optional(),
  enabled: z.boolean().optional(),
  sortOrder: z.number().int().min(0).max(100000).optional(),
};
const service = z.object(serviceFields).superRefine((value, ctx) => {
  if (!value.url && !value.publicUrl && !value.internalUrl) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['url'], message: 'at least one service URL is required' });
  }
});
const servicePatch = z.object(serviceFields).partial();
const importService = z.object({
  groupSlug: z.string().regex(/^[a-z0-9-]+$/).optional(),
  name: z.string().trim().min(1).max(100),
  slug: z.string().regex(/^[a-z0-9-]+$/),
  description: z.string().max(500).optional(),
  url: optionalTarget,
  publicUrl: optionalTarget,
  internalUrl: optionalTarget,
  healthUrl: z.string().url().nullable().optional(),
  icon: z.string().max(500).nullable().optional(),
  tags: z.array(z.string().max(40)).max(20).optional(),
}).superRefine((value, ctx) => {
  if (!value.url && !value.publicUrl && !value.internalUrl) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['url'], message: 'at least one service URL is required' });
  }
});
const importSchema = z.object({ groups: z.array(group).max(100), services: z.array(importService).max(500) });
const settingsPatch = z.object({ homeFont: z.enum(HOME_FONT_IDS) }).strict();
const dummyPasswordHash = hashPassword('nexus-panel-invalid-account-password');
declare module 'fastify' {
  interface FastifyRequest { currentUser?: any }
}

function isUniqueConstraint(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error &&
    (error as { code?: unknown }).code === 'SQLITE_CONSTRAINT_UNIQUE';
}

function parseHttpOrigin(value: string): URL | undefined {
  try {
    const parsed = new URL(value);
    if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password ||
        parsed.pathname !== '/' || parsed.search || parsed.hash) return undefined;
    return parsed;
  } catch {
    return undefined;
  }
}

function configuredPublicOrigin(): string | undefined {
  const value = process.env.PUBLIC_ORIGIN;
  if (!value) return undefined;
  const parsed = parseHttpOrigin(value);
  if (!parsed) throw new Error('PUBLIC_ORIGIN must be an HTTP(S) origin without credentials, path, query, or fragment');
  return parsed.origin;
}

function serviceTargets(input: { url?: string | null; publicUrl?: string | null; internalUrl?: string | null }, current?: { publicUrl: string | null; internalUrl: string | null }) {
  const publicUrl = input.publicUrl != null ? input.publicUrl
    : input.url !== undefined ? input.url
    : input.publicUrl !== undefined ? null
    : current?.publicUrl ?? null;
  const internalUrl = input.internalUrl !== undefined ? input.internalUrl : current?.internalUrl ?? null;
  return { publicUrl, internalUrl };
}

async function validateServiceTargets(
  input: { url?: string | null; publicUrl?: string | null; internalUrl?: string | null },
  current?: { publicUrl: string | null; internalUrl: string | null },
) {
  const targets = serviceTargets(input, current);
  if (!targets.publicUrl && !targets.internalUrl) throw new Error('service_target_required');
  if (targets.publicUrl) await validateTargetUrl(targets.publicUrl);
  if (targets.internalUrl) await validateTargetUrl(targets.internalUrl);
  return targets;
}

export function buildApp(store = new Store(), appSettings = new AppSettings()): FastifyInstance {
  const publicOrigin = configuredPublicOrigin();
  const loginUsername = configuredLoginUsername();
  const loginIdentity = authLoginIdentity(Boolean(loginUsername));
  const app = Fastify({ logger: process.env.NODE_ENV !== 'test', bodyLimit: 2 * 1024 * 1024 });
  app.register(cookie);
  const cookieName = 'nexus_session';
  const secure = process.env.NODE_ENV === 'production';
  app.addHook('onSend', async (request, reply, payload) => {
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('X-Frame-Options', 'DENY');
    reply.header('Referrer-Policy', 'same-origin');
    reply.header('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    const nonSuccess = reply.statusCode < 200 || reply.statusCode >= 300;
    if (nonSuccess && reply.hasHeader('cache-control') &&
        !['no-store', 'no-cache'].includes(String(reply.getHeader('cache-control')))) {
      reply.header('Cache-Control', 'no-store');
    }
    if ((request.url.startsWith('/api/') || nonSuccess) && !reply.hasHeader('cache-control')) {
      reply.header('Cache-Control', 'no-store');
    }
    return payload;
  });
  app.setErrorHandler((error: FastifyError, request, reply) => {
    const status = error.statusCode && error.statusCode >= 400 && error.statusCode < 500
      ? error.statusCode
      : 500;
    if (status >= 500) {
      request.log.error(
        { err: error, reqId: request.id, method: request.method, url: request.url },
        'unhandled server error',
      );
    }
    const codes: Record<number, string> = {
      400: 'invalid_json', 404: 'not_found', 405: 'method_not_allowed',
      413: 'payload_too_large', 415: 'json_required', 429: 'rate_limited',
    };
    const code = codes[status] ?? (status === 500 ? 'internal_error' : 'request_rejected');
    return reply.code(status).send({ error: code });
  });
  app.setNotFoundHandler((_request, reply) => reply.code(404).send({ error: 'not_found' }));
  const auth = async (req: FastifyRequest, reply: any) => {
    const token = req.cookies[cookieName];
    const session = token && store.getSession(tokenHash(token));
    if (!session || !Number.isFinite(Date.parse(session.expiresAt)) || Date.parse(session.expiresAt) <= Date.now()) {
      return reply.code(401).send({ error: 'unauthorized' });
    }
    const user = store.getUser(session.userId);
    if (!user) return reply.code(401).send({ error: 'unauthorized' });
    req.currentUser = user;
  };
  const role = (roles: Role[]) => async (req: FastifyRequest, reply: any) => {
    await auth(req, reply);
    if (reply.sent) return;
    if (!roles.includes(req.currentUser.role)) return reply.code(403).send({ error: 'forbidden' });
  };
  const recordId = async (req: FastifyRequest, reply: any) => {
    const id = (req.params as { id?: unknown }).id;
    if (typeof id !== 'string' || !/^[1-9]\d*$/.test(id) || !Number.isSafeInteger(Number(id))) {
      return reply.code(400).send({ error: 'invalid_id' });
    }
  };
  const attempts = new Map<string, { n: number; t: number }>();
  const limit = async (req: FastifyRequest, reply: any) => {
    const key = req.ip;
    const now = Date.now();
    const current = attempts.get(key);
    if (current && current.t > now && current.n >= 10) return reply.code(429).send({ error: 'rate_limited' });
    if (!current || current.t <= now) attempts.set(key, { n: 1, t: now + 60000 });
    else current.n += 1;
    if (attempts.size > 10000) {
      for (const [ip, entry] of attempts) if (entry.t <= now) attempts.delete(ip);
    }
    if (attempts.size > 12000) return reply.code(429).send({ error: 'rate_limited' });
  };
  app.addHook('preHandler', async (req, reply) => {
    if (!['POST', 'PATCH', 'DELETE'].includes(req.method)) return;
    const mediaType = req.headers['content-type']?.split(';')[0]?.trim().toLowerCase();
    if (mediaType !== 'application/json' && !mediaType?.endsWith('+json')) {
      return reply.code(415).send({ error: 'json_required' });
    }
    const origin = req.headers.origin;
    if (origin) {
      const parsed = parseHttpOrigin(origin);
      const allowed = parsed && (publicOrigin
        ? parsed.origin === publicOrigin
        : parsed.host.toLowerCase() === String(req.headers.host || '').toLowerCase());
      if (!allowed) return reply.code(403).send({ error: 'origin_forbidden' });
    }
  });
  registerTaskRoutes(app, auth);
  registerIntegrationRoutes(app, auth);

  app.get('/api/health', { logLevel: 'silent' }, async () => ({
    status: 'ok',
    version: process.env.APP_VERSION || 'dev',
    timestamp: new Date().toISOString(),
  }));
  app.get('/api/auth/status', async () => ({
    bootstrapped: store.userCount() > 0,
    ...(loginUsername ? { usernameLoginEnabled: true } : {}),
  }));
  app.post('/api/auth/bootstrap', { preHandler: limit }, async (req, reply) => {
    const parsed = z.object({ email: authEmail, password: z.string().min(12).max(200) }).safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: 'invalid_input', details: parsed.error.flatten() });
    const passwordHash = hashPassword(parsed.data.password);
    try {
      const user = store.transactionImmediate(() => {
        if (store.userCount()) throw new Error('already');
        return store.createUser(parsed.data.email, passwordHash, 'admin');
      });
      return reply.code(201).send({ user });
    } catch (error: any) {
      const code = error.message === 'already' ? 'already_bootstrapped' : 'bootstrap_failed';
      return reply.code(409).send({ error: code });
    }
  });
  app.post('/api/auth/login', { preHandler: limit }, async (req, reply) => {
    const parsed = z.object({ email: loginIdentity, password: z.string().min(1).max(200) }).safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: 'invalid_input' });
    const email = loginUsername && parsed.data.email === loginUsername.username
      ? store.getUser(loginUsername.userId)?.email
      : parsed.data.email;
    const user = email ? store.getUserByEmail(email) : undefined;
    const validPassword = verifyPassword(parsed.data.password, user?.passwordHash ?? dummyPasswordHash);
    if (!user || !validPassword) return reply.code(401).send({ error: 'invalid_credentials' });

    store.purgeSessions();
    const token = randomToken();
    const expires = new Date(Date.now() + 28800000).toISOString();
    store.saveSession(tokenHash(token), user.id, expires);
    reply.setCookie(cookieName, token, {
      httpOnly: true,
      sameSite: 'lax',
      secure,
      path: '/',
      expires: new Date(expires),
    });
    return { user: { id: user.id, email: user.email, role: user.role, createdAt: user.createdAt } };
  });
  app.post('/api/auth/logout', { preHandler: auth }, async (req, reply) => {
    const token = req.cookies[cookieName];
    if (token) store.deleteSession(tokenHash(token));
    reply.clearCookie(cookieName, { path: '/', httpOnly: true, sameSite: 'lax', secure });
    return { ok: true };
  });
  app.get('/api/auth/me', { preHandler: auth }, async req => ({ user: req.currentUser }));
  app.get('/api/settings', { preHandler: auth }, async () => ({ homeFont: appSettings.getHomeFont() }));
  app.patch('/api/settings', { preHandler: role(['admin']) }, async (req, reply) => {
    const parsed = settingsPatch.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: 'invalid_input' });
    appSettings.setHomeFont(parsed.data.homeFont);
    return { homeFont: parsed.data.homeFont };
  });
  app.get('/api/overview', { preHandler: auth }, async () => store.overview());
  app.get('/api/groups', { preHandler: auth }, async () => ({ groups: store.listGroups() }));
  app.post('/api/groups', { preHandler: role(['admin', 'operator']) }, async (req, reply) => {
    const parsed = groupCreate.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: 'invalid_input', details: parsed.error.flatten() });
    try {
      return reply.code(201).send({ group: store.createGroup(parsed.data) });
    } catch (error) {
      if (isUniqueConstraint(error)) return reply.code(409).send({ error: 'group_exists' });
      throw error;
    }
  });
  app.get('/api/export/directory', { preHandler: role(['admin']) }, async (_req, reply) => {
    const groups = store.listGroups();
    const groupSlugById = new Map(groups.map(item => [item.id, item.slug]));
    const services = store.listServices();
    const body = {
      version: 1,
      exportedAt: new Date().toISOString(),
      groups: groups.map(item => ({ name: item.name, slug: item.slug, color: item.color })),
      services: services.map(item => {
        const groupSlug = item.groupId != null ? groupSlugById.get(item.groupId) : undefined;
        return {
          ...(groupSlug ? { groupSlug } : {}),
          name: item.name,
          slug: item.slug,
          description: item.description,
          ...(item.publicUrl != null
            ? { url: item.publicUrl }
            : !item.internalUrl && item.url
              ? { url: item.url }
              : {}),
          publicUrl: item.publicUrl,
          internalUrl: item.internalUrl,
          healthUrl: item.healthUrl,
          icon: item.icon,
          tags: item.tags,
        };
      }),
    };
    reply.header('Cache-Control', 'no-store');
    reply.header('Content-Disposition', 'attachment; filename="nexus-panel-directory.json"');
    return reply.send(body);
  });
  app.patch('/api/groups/:id', { preHandler: [role(['admin', 'operator']), recordId] }, async (req, reply) => {
    const parsed = group.partial().extend({ sortOrder: z.number().int().min(0).max(100000).optional() }).safeParse(req.body);
    const id = Number((req.params as any).id);
    if (!parsed.success) return reply.code(400).send({ error: 'invalid_input' });
    try {
      const updated = store.updateGroup(id, parsed.data);
      return updated ? { group: updated } : reply.code(404).send({ error: 'not_found' });
    } catch (error) {
      if (isUniqueConstraint(error)) return reply.code(409).send({ error: 'group_exists' });
      throw error;
    }
  });
  app.delete('/api/groups/:id', { preHandler: [role(['admin']), recordId] }, async req => {
    store.deleteGroup(Number((req.params as any).id));
    return { ok: true };
  });
  app.post('/api/import/sun-panel', { bodyLimit: 1024 * 1024, preHandler: role(['admin']) }, async (req, reply) => {
    const raw = JSON.stringify(req.body ?? {});
    if (Buffer.byteLength(raw, 'utf8') > 1024 * 1024) return reply.code(413).send({ error: 'payload_too_large' });
    const parsed = importSchema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: 'invalid_input', details: parsed.error.flatten() });
    const targets = new Set<string>();
    try {
      for (const item of parsed.data.services) {
        const addresses = serviceTargets(item);
        if (!addresses.publicUrl && !addresses.internalUrl) return reply.code(400).send({ error: 'invalid_input' });
        if (addresses.publicUrl) targets.add(addresses.publicUrl);
        if (addresses.internalUrl) targets.add(addresses.internalUrl);
        if (item.healthUrl) targets.add(item.healthUrl);
      }
    } catch {
      return reply.code(400).send({ error: 'invalid_target' });
    }
    const targetList = [...targets];
    let nextTarget = 0;
    let invalidTarget = false;
    const validateWorker = async () => {
      while (!invalidTarget) {
        const index = nextTarget++;
        if (index >= targetList.length) return;
        try {
          await validateTargetUrl(targetList[index]!);
        } catch {
          invalidTarget = true;
          return;
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(8, targetList.length) }, validateWorker));
    if (invalidTarget) return reply.code(400).send({ error: 'invalid_target' });
    try {
      const imported = store.transactionImmediate(() => {
        const groupsBySlug = new Map(store.listGroups().map(item => [item.slug, item]));
        let groupCount = 0;
        let serviceCount = 0;
        for (const item of parsed.data.groups) {
          const created = store.createGroup(item);
          groupsBySlug.set(created.slug, created);
          groupCount += 1;
        }
        for (const item of parsed.data.services) {
          const groupId = item.groupSlug ? groupsBySlug.get(item.groupSlug)?.id : null;
          if (item.groupSlug && !groupId) throw new Error('missing_group');
          store.createService({ ...item, groupId });
          serviceCount += 1;
        }
        store.addEvent(null, 'import', 'Imported Sun-Panel data', { groups: groupCount, services: serviceCount });
        return { groups: groupCount, services: serviceCount };
      });
      return { imported };
    } catch (error: any) {
      if (error.message === 'missing_group') return reply.code(400).send({ error: 'missing_group' });
      return reply.code(409).send({ error: 'import_conflict' });
    }
  });
  app.get('/api/services', { preHandler: auth }, async () => ({ services: store.listServices() }));
  app.post('/api/services', { preHandler: role(['admin', 'operator']) }, async (req, reply) => {
    const parsed = service.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: 'invalid_input', details: parsed.error.flatten() });
    try {
      await validateServiceTargets(parsed.data);
      if (parsed.data.healthUrl) await validateTargetUrl(parsed.data.healthUrl);
    } catch {
      return reply.code(400).send({ error: 'invalid_target' });
    }
    if (parsed.data.groupId != null && !store.getGroup(parsed.data.groupId)) {
      return reply.code(400).send({ error: 'invalid_group' });
    }
    try {
      return reply.code(201).send({ service: store.createService(parsed.data) });
    } catch (error) {
      if (isUniqueConstraint(error)) return reply.code(409).send({ error: 'service_exists' });
      if ((error as Error).message === 'service_target_required') return reply.code(400).send({ error: 'invalid_input' });
      throw error;
    }
  });
  app.patch('/api/services/:id', { preHandler: [role(['admin', 'operator']), recordId] }, async (req, reply) => {
    const parsed = servicePatch.safeParse(req.body);
    const id = Number((req.params as any).id);
    if (!parsed.success) return reply.code(400).send({ error: 'invalid_input' });
    const current = store.getService(id);
    if (!current) return reply.code(404).send({ error: 'not_found' });
    try {
      await validateServiceTargets(parsed.data, current);
      if (parsed.data.healthUrl) await validateTargetUrl(parsed.data.healthUrl);
    } catch {
      return reply.code(400).send({ error: 'invalid_target' });
    }
    if (parsed.data.groupId != null && !store.getGroup(parsed.data.groupId)) {
      return reply.code(400).send({ error: 'invalid_group' });
    }
    try {
      const updated = store.updateService(id, parsed.data);
      return updated ? { service: updated } : reply.code(404).send({ error: 'not_found' });
    } catch (error) {
      if (isUniqueConstraint(error)) return reply.code(409).send({ error: 'service_exists' });
      if ((error as Error).message === 'service_target_required') return reply.code(400).send({ error: 'invalid_input' });
      throw error;
    }
  });
  app.delete('/api/services/:id', { preHandler: [role(['admin']), recordId] }, async req => {
    store.deleteService(Number((req.params as any).id));
    return { ok: true };
  });
  const healthChecks = new Map<number, Promise<{
    service: ReturnType<Store['getService']>;
    result: { status: string; latencyMs: number; httpStatus?: number; message: string };
  } | null>>();
  app.post<{ Params: { id: string } }>('/api/services/:id/check', {
    preHandler: [role(['admin', 'operator']), recordId],
  }, async (req, reply) => {
    const id = Number(req.params.id);
    const service = store.getService(id);
    if (!service) return reply.code(404).send({ error: 'not_found' });
    let pending = healthChecks.get(id);
    if (!pending) {
      pending = (async () => {
        const started = performance.now();
        let httpStatus: number | undefined;
        try {
          httpStatus = await probeHealth(service.healthUrl || service.url);
        } catch {
          // A failed probe is an offline result.
        }
        const latencyMs = Math.round(performance.now() - started);
        const status = httpStatus === undefined || httpStatus >= 500
          ? 'offline'
          : httpStatus < 400 ? 'healthy' : 'degraded';
        const message = httpStatus === undefined ? 'Request failed' : `HTTP ${httpStatus}`;
        const updated = store.transactionImmediate(() => {
          const result = store.updateService(id, { status, latencyMs, lastCheckedAt: new Date().toISOString() });
          if (result) store.addEvent(id, 'health_check', message, { status, latencyMs });
          return result;
        });
        return updated ? { service: updated, result: { status, latencyMs, httpStatus, message } } : null;
      })().finally(() => {
        if (healthChecks.get(id) === pending) healthChecks.delete(id);
      });
      healthChecks.set(id, pending);
    }
    const result = await pending;
    return result ?? reply.code(404).send({ error: 'not_found' });
  });
  app.get('/api/events', { preHandler: auth }, async req => ({
    events: store.listEvents(Number((req.query as any)?.limit || 50)),
  }));
  const root = path.resolve(process.env.CLIENT_DIST || path.resolve(process.cwd(), 'dist/client'));
  const sendClientFile = async (baseDir: string, filePath: string, reply: any, cacheControl: string) => {
    const resolved = path.resolve(baseDir, filePath);
    const relative = path.relative(baseDir, resolved);
    if (relative === '' || relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative)) {
      return reply.code(404).send({ error: 'not_found' });
    }

    let stat: fs.Stats;
    try {
      stat = await fs.promises.stat(resolved);
    } catch {
      return reply.code(404).send({ error: 'not_found' });
    }
    if (!stat.isFile()) return reply.code(404).send({ error: 'not_found' });

    const extension = path.extname(resolved);
    const contentTypes: Record<string, string> = {
      '.html': 'text/html; charset=utf-8',
      '.js': 'text/javascript; charset=utf-8',
      '.css': 'text/css; charset=utf-8',
      '.svg': 'image/svg+xml',
      '.png': 'image/png',
      '.woff2': 'font/woff2',
    };
    reply.header('Cache-Control', cacheControl);
    reply.header('Content-Length', stat.size);
    return reply.type(contentTypes[extension] || 'application/octet-stream').send(fs.createReadStream(resolved));
  };
  app.get('/', async (_req, reply) => sendClientFile(root, 'index.html', reply, 'no-cache'));
  app.get('/assets/*', async (req, reply) => sendClientFile(
    path.join(root, 'assets'),
    (req.params as any)['*'],
    reply,
    'public, max-age=31536000, immutable',
  ));
  return app;
}
