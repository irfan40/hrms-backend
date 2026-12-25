import crypto from 'crypto';
import { config } from '../config/env';

export const ROLES = ['Admin', 'HR', 'Manager', 'ESS'] as const;
export type Role = (typeof ROLES)[number];

export interface AccessTokenClaims {
  sub: string; // User document id
  username: string;
  name: string;
  role: Role;
  email?: string;
  employeeId?: string;
  /** Set while the account still has a temporary password: only the auth endpoints are usable. */
  pwc?: boolean;
  jti: string;
  iat: number;
  /** Issue time in milliseconds, used for session revocation cut-offs. */
  iatMs: number;
  exp: number;
}

const HEADER = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');

const sign = (data: string): string =>
  crypto.createHmac('sha256', config.JWT_SECRET).update(data).digest('base64url');

export function signAccessToken(
  claims: Omit<AccessTokenClaims, 'jti' | 'iat' | 'iatMs' | 'exp'>,
  ttlSeconds: number = config.JWT_EXPIRES_IN
): { token: string; claims: AccessTokenClaims } {
  const nowMs = Date.now();
  const now = Math.floor(nowMs / 1000);
  const full: AccessTokenClaims = {
    ...claims,
    jti: crypto.randomUUID(),
    iat: now,
    iatMs: nowMs,
    exp: now + ttlSeconds,
  };
  const body = Buffer.from(JSON.stringify(full)).toString('base64url');
  const signature = sign(`${HEADER}.${body}`);
  return { token: `${HEADER}.${body}.${signature}`, claims: full };
}

/**
 * Verifies signature (constant-time), algorithm and expiry. Returns null on any failure.
 */
export function verifyAccessToken(token: string): AccessTokenClaims | null {
  if (typeof token !== 'string' || token.length > 4096) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [header, body, signature] = parts;
  if (header !== HEADER) return null;

  const expected = Buffer.from(sign(`${header}.${body}`));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !crypto.timingSafeEqual(expected, given)) return null;

  try {
    const claims = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as AccessTokenClaims;
    const now = Math.floor(Date.now() / 1000);
    if (typeof claims.exp !== 'number' || claims.exp <= now) return null;
    if (!claims.sub || !claims.jti || typeof claims.iatMs !== 'number' || !(ROLES as readonly string[]).includes(claims.role)) return null;
    return claims;
  } catch {
    return null;
  }
}
