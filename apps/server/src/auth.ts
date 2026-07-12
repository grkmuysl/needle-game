import { scryptSync, randomBytes, timingSafeEqual, createHmac } from 'node:crypto';

/**
 * Self-contained auth primitives — no external deps.
 * Passwords: scrypt with a per-user random salt, stored as "salt:hash" hex.
 * Tokens: stateless HMAC-signed "uid.iat.sig" (base64url), verified on each use.
 */

const AUTH_SECRET = process.env.AUTH_SECRET || 'dev-needle-auth-secret-change-me';
const TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const SCRYPT_KEYLEN = 64;

export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(password, salt, SCRYPT_KEYLEN);
  return `${salt.toString('hex')}:${hash.toString('hex')}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [saltHex, hashHex] = stored.split(':');
  if (!saltHex || !hashHex) return false;
  const expected = Buffer.from(hashHex, 'hex');
  const actual = scryptSync(password, Buffer.from(saltHex, 'hex'), SCRYPT_KEYLEN);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

function sign(data: string): string {
  return createHmac('sha256', AUTH_SECRET).update(data).digest('base64url');
}

/** Issue a signed token bearing the user id and issue time. */
export function signToken(userId: number): string {
  const payload = `${userId}.${Date.now()}`;
  return `${payload}.${sign(payload)}`;
}

/** Verify a token's signature + expiry; returns the user id or null. */
export function verifyToken(token: string | undefined | null): number | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [uidStr, iatStr, sig] = parts;
  const payload = `${uidStr}.${iatStr}`;
  const expected = sign(payload);
  // constant-time compare of the signatures
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  const iat = Number(iatStr);
  const uid = Number(uidStr);
  if (!Number.isInteger(uid) || !Number.isFinite(iat) || Date.now() - iat > TOKEN_TTL_MS) return null;
  return uid;
}

/** Pull a bearer token out of an Authorization header. */
export function bearerToken(header: string | undefined): string | null {
  if (!header) return null;
  const m = header.match(/^Bearer\s+(.+)$/i);
  return m ? m[1] : null;
}
