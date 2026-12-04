import { randomBytes, scryptSync, timingSafeEqual, createHash } from 'node:crypto';

export function passwordHash(password, salt = randomBytes(16).toString('hex')) {
  return `scrypt:${salt}:${scryptSync(password, salt, 64).toString('hex')}`;
}
export function verifyPassword(password, encoded) {
  if (typeof password !== 'string' || password.length > 256 || !/^scrypt:[a-f0-9]{32}:[a-f0-9]{128}$/.test(encoded || '')) return false;
  const [, salt, digest] = encoded.split(':');
  return timingSafeEqual(scryptSync(password, salt, 64), Buffer.from(digest, 'hex'));
}
export const token = () => randomBytes(32).toString('hex');
export const tokenHash = (value) => createHash('sha256').update(value).digest('hex');
export function sessionCookie(value, secure = false, maxAge = 28800) {
  return `studio_session=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure ? '; Secure' : ''}`;
}
export function cookieToken(req) {
  const match = String(req.headers.cookie || '').match(/(?:^|;\s*)studio_session=([a-f0-9]{64})(?:;|$)/);
  return match?.[1] || '';
}
export function sameOrigin(req, origin) {
  return req.headers.origin === origin && !['cross-site', 'same-site'].includes(req.headers['sec-fetch-site']);
}
export function createRateLimiter(limit, windowMs, maxEntries = 10000) {
  const buckets = new Map();
  return (key, now = Date.now()) => {
    let entry = buckets.get(key);
    if (!entry || entry.expires <= now) {
      if (buckets.size >= maxEntries) for (const [k, v] of buckets) if (v.expires <= now) buckets.delete(k);
      if (buckets.size >= maxEntries) return false;
      entry = { count: 0, expires: now + windowMs }; buckets.set(key, entry);
    }
    return ++entry.count <= limit;
  };
}
