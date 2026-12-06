import { afterEach, describe, expect, it } from 'vitest';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { buildApp } from '../../src/server/app.js';
import { Store } from '../../src/server/db.js';

describe('client static serving', () => {
  const previousClientDist = process.env.CLIENT_DIST;
  let temporaryClientDist: string | undefined;
  let app: ReturnType<typeof buildApp> | undefined;
  let store: Store | undefined;

  afterEach(async () => {
    if (app) await app.close();
    store?.db.close();
    if (temporaryClientDist) await rm(temporaryClientDist, { recursive: true, force: true });
    if (previousClientDist === undefined) delete process.env.CLIENT_DIST;
    else process.env.CLIENT_DIST = previousClientDist;
  });

  it('serves the SPA root as UTF-8 HTML', async () => {
    temporaryClientDist = await mkdtemp(path.join(os.tmpdir(), 'nexus-client-'));
    await writeFile(
      path.join(temporaryClientDist, 'index.html'),
      '<!doctype html><html><body><main>Nexus test shell</main></body></html>',
      'utf8',
    );
    await mkdir(path.join(temporaryClientDist, 'assets'));
    await writeFile(path.join(temporaryClientDist, 'assets', 'app-hash.js'), 'console.log("asset")', 'utf8');
    process.env.CLIENT_DIST = temporaryClientDist;
    store = new Store(':memory:');
    app = buildApp(store);
    await app.ready();

    const response = await app.inject({ method: 'GET', url: '/' });

    expect(response.statusCode).toBe(200);
    expect(response.headers['content-type']).toBe('text/html; charset=utf-8');
    expect(response.headers['cache-control']).toBe('no-cache');
    expect(response.body).toContain('Nexus test shell');
    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers['x-frame-options']).toBe('DENY');
    expect(response.headers['referrer-policy']).toBe('same-origin');
    expect(response.headers['permissions-policy']).toBe('camera=(), microphone=(), geolocation=()');

    const asset = await app.inject({ method: 'GET', url: '/assets/app-hash.js?font-retry=again' });
    expect(asset.statusCode).toBe(200);
    expect(asset.headers['cache-control']).toBe('public, max-age=31536000, immutable');
    expect(asset.headers['content-length']).toBe(String(Buffer.byteLength('console.log("asset")')));

    const missing = await app.inject({ method: 'GET', url: '/assets/missing.js' });
    expect(missing.statusCode).toBe(404);
    expect(missing.json()).toEqual({ error: 'not_found' });
    expect(missing.headers['cache-control']).toBe('no-store');

    const traversal = await app.inject({ method: 'GET', url: '/assets/..%2findex.html' });
    expect(traversal.statusCode).toBe(404);
    expect(traversal.json()).toEqual({ error: 'not_found' });
    expect(traversal.headers['cache-control']).toBe('no-store');

    const health = await app.inject({ method: 'GET', url: '/api/health' });
    expect(health.headers['cache-control']).toBe('no-store');
    expect(health.headers['x-frame-options']).toBe('DENY');
  });
});
