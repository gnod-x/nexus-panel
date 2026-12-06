import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import net from 'node:net';

const blockedHosts = new Set(['metadata.google.internal', 'metadata.google.com', 'instance-data.ec2.internal', 'metadata.azure.internal']);
const blockedAddresses = new Set(['169.254.169.254','169.254.170.2','100.100.100.200','fd00:ec2::254']);
const blockedRanges = [
  '0.0.0.0/8', '127.0.0.0/8', '169.254.0.0/16', '192.0.0.0/24', '192.0.2.0/24',
  '192.88.99.0/24', '198.18.0.0/15', '198.51.100.0/24', '203.0.113.0/24',
  '224.0.0.0/4', '240.0.0.0/4', '255.255.255.255/32',
  '::/96', '::ffff:0:0/96', '64:ff9b::/96', '64:ff9b:1::/48', '100::/64',
  '2001::/23', '2001:db8::/32', '2002::/16', 'fe80::/10', 'ff00::/8',
];
const blockedMetadataIPv6 = new net.BlockList();
blockedMetadataIPv6.addSubnet('fd00:ec2::', 64, 'ipv6');
const blockedIPv4Addresses = new net.BlockList();
const blockedIPv6Addresses = new net.BlockList();
for (const address of blockedAddresses) {
  const family = net.isIP(address);
  if (family === 4) blockedIPv4Addresses.addAddress(address, 'ipv4');
  else if (family === 6) blockedIPv6Addresses.addAddress(address, 'ipv6');
}
const blockedIPv4Ranges = new net.BlockList();
const blockedIPv6Ranges = new net.BlockList();
for (const range of blockedRanges) {
  const [address, prefixText] = range.split('/');
  const family = net.isIP(address ?? '');
  if (family === 4 && prefixText !== undefined) blockedIPv4Ranges.addSubnet(address!, Number(prefixText), 'ipv4');
  else if (family === 6 && prefixText !== undefined) blockedIPv6Ranges.addSubnet(address!, Number(prefixText), 'ipv6');
}
const embeddedIPv4 = new net.BlockList();
embeddedIPv4.addSubnet('::', 96, 'ipv6');
embeddedIPv4.addSubnet('::ffff:0:0', 96, 'ipv6');
embeddedIPv4.addSubnet('64:ff9b::', 96, 'ipv6');
embeddedIPv4.addSubnet('64:ff9b:1::', 48, 'ipv6');
let allowedCidrSource: string | undefined;
let allowedCidrLists = { ipv4: new net.BlockList(), ipv6: new net.BlockList() };

function configuredAllowedNetworks(): typeof allowedCidrLists {
  const source = process.env.HEALTH_ALLOWED_CIDRS || '';
  if (source === allowedCidrSource) return allowedCidrLists;
  const compiled = { ipv4: new net.BlockList(), ipv6: new net.BlockList() };
  for (const part of source.split(',')) {
    const cidr = part.trim();
    if (!cidr) continue;
    const parts = cidr.split('/');
    if (parts.length > 2) continue;
    if (parts.length === 2 && !/^\d+$/.test(parts[1]!)) continue;
    const [address, prefixText] = parts;
    const family = net.isIP(address ?? '');
    if (!family) continue;
    const prefix = prefixText === undefined ? (family === 4 ? 32 : 128) : Number(prefixText);
    const maxPrefix = family === 4 ? 32 : 128;
    if (!Number.isInteger(prefix) || prefix < 0 || prefix > maxPrefix) continue;
    try { compiled[family === 4 ? 'ipv4' : 'ipv6'].addSubnet(address!, prefix, family === 4 ? 'ipv4' : 'ipv6'); }
    catch { /* Invalid environment fragments are ignored safely. */ }
  }
  allowedCidrSource = source;
  allowedCidrLists = compiled;
  return compiled;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('base64url');
  const hash = crypto.scryptSync(password, salt, 64).toString('base64url');
  return `scrypt:${salt}:${hash}`;
}

export function verifyPassword(password: string, encoded: string): boolean {
  const [, salt, expected] = encoded.split(':');
  if (!salt || !expected) return false;
  const actual = crypto.scryptSync(password, salt, 64).toString('base64url');
  const actualBytes=Buffer.from(actual), expectedBytes=Buffer.from(expected);
  return actualBytes.length===expectedBytes.length && crypto.timingSafeEqual(actualBytes, expectedBytes);
}

export function randomToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

export function tokenHash(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function isPrivateIp(address: string): boolean {
  if (net.isIPv4(address)) {
    const parts=address.split('.').map(Number),a=parts[0]??-1,b=parts[1]??-1;
    return a === 10 || a === 127 || a === 0 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254) || (a === 100 && b >= 64 && b <= 127);
  }
  if (net.isIPv6(address)) {
    const normalized = address.toLowerCase();
    return normalized === '::1' || normalized === '::' || normalized.startsWith('fc') || normalized.startsWith('fd') || normalized.startsWith('fe80:') || normalized.startsWith('::ffff:');
  }
  return false;
}

function isBlockedAddress(ip: string): boolean {
  const family = net.isIP(ip);
  if (family === 4) return blockedIPv4Addresses.check(ip, 'ipv4');
  if (family === 6) return blockedIPv6Addresses.check(ip, 'ipv6');
  return false;
}

function isBlockedRange(ip: string): boolean {
  const family = net.isIP(ip);
  if (family === 4) return blockedIPv4Ranges.check(ip, 'ipv4');
  if (family === 6) return blockedIPv6Ranges.check(ip, 'ipv6');
  return false;
}

function isBlockedMetadata(ip: string): boolean {
  return isBlockedAddress(ip) || (net.isIPv6(ip) && blockedMetadataIPv6.check(ip, 'ipv6'));
}

async function resolveAnswers(host: string): Promise<string[]> {
  return net.isIP(host) ? [host] : (await dns.lookup(host, { all:true, verbatim:true })).map(row=>row.address);
}

function assertAnswersAllowed(addresses: string[]) {
  if (!addresses.length) throw new Error('Target host could not be resolved');
  const allowed=configuredAllowedNetworks();
  for (const ip of addresses) {
    if (net.isIPv6(ip) && embeddedIPv4.check(ip, 'ipv6')) throw new Error('Translated target addresses are not allowed');
    if (isBlockedMetadata(ip)) throw new Error('Metadata target is blocked');
    if (isBlockedRange(ip)) throw new Error('Non-routable target is blocked');
    if (!isPrivateIp(ip)) continue;
    const family = net.isIPv4(ip) ? 'ipv4' : 'ipv6';
    if (!allowed[family].check(ip, family)) {
      throw new Error('Private target is outside HEALTH_ALLOWED_CIDRS');
    }
  }
}

export async function validateTargetUrl(raw: string): Promise<URL> {
  let parsed: URL;
  try { parsed = new URL(raw); } catch { throw new Error('Invalid target URL'); }
  if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('Only HTTP and HTTPS targets are supported');
  if (parsed.username || parsed.password) throw new Error('Target credentials are not allowed');
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g,'');
  const policyHost = host.replace(/\.$/, '');
  if (blockedHosts.has(policyHost) || isBlockedMetadata(host)) throw new Error('Target host is blocked');
  assertAnswersAllowed(await resolveAnswers(host));
  return parsed;
}

export async function resolveTarget(raw: string): Promise<{ url: URL; address: string }> {
  let url: URL;
  try { url = new URL(raw); } catch { throw new Error('Invalid target URL'); }
  const host=url.hostname.toLowerCase().replace(/^\[|\]$/g,'');
  if (!['http:','https:'].includes(url.protocol) || url.username || url.password || blockedHosts.has(host.replace(/\.$/, '')) || isBlockedMetadata(host)) throw new Error('Target URL is not allowed');
  const addresses=await resolveAnswers(host);
  assertAnswersAllowed(addresses);
  const address=addresses[0];
  if(address===undefined)throw new Error('Target host could not be resolved');
  return { url, address };
}

export function safeJson(value: unknown): string {
  return JSON.stringify(value ?? {});
}
