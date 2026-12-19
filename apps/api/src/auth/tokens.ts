import { createHash, createHmac, randomBytes } from 'node:crypto';
import { jwtVerify, SignJWT } from 'jose';
import { env } from '../config/env.js';

const SECRET = new TextEncoder().encode(env.AUTH_SECRET);
const ISSUER = 'armoosa-api';
const ALGORITHM = 'HS256';

/** Short, because it is accepted without asking the database. */
export const ACCESS_TOKEN_SECONDS = 15 * 60;
/** A device that is not used for this long must sign in again. */
export const SESSION_SECONDS = 7 * 24 * 60 * 60;

export interface AccessClaims {
  readonly userId: string;
  readonly sessionId: string;
}

export function signAccessToken({ userId, sessionId }: AccessClaims): Promise<string> {
  return new SignJWT({ sid: sessionId })
    .setProtectedHeader({ alg: ALGORITHM })
    .setIssuer(ISSUER)
    .setSubject(userId)
    .setIssuedAt()
    .setExpirationTime(`${ACCESS_TOKEN_SECONDS}s`)
    .sign(SECRET);
}

export async function verifyAccessToken(token: string): Promise<AccessClaims | null> {
  try {
    const { payload } = await jwtVerify(token, SECRET, { issuer: ISSUER, algorithms: [ALGORITHM] });
    return typeof payload.sub === 'string' && typeof payload.sid === 'string'
      ? { userId: payload.sub, sessionId: payload.sid }
      : null;
  } catch {
    return null;
  }
}

const RESET_ISSUER = 'armoosa-password-reset';
const RESET_SECONDS = 30 * 60;

export interface ResetClaims {
  readonly userId: string;
  /** Fingerprint of the password that the link replaces. */
  readonly oldPassword: string;
}

/** Another issuer than the access token, so neither can be used as the other. */
export function signResetToken({ userId, oldPassword }: ResetClaims): Promise<string> {
  return new SignJWT({ old: oldPassword })
    .setProtectedHeader({ alg: ALGORITHM })
    .setIssuer(RESET_ISSUER)
    .setSubject(userId)
    .setIssuedAt()
    .setExpirationTime(`${RESET_SECONDS}s`)
    .sign(SECRET);
}

export async function verifyResetToken(token: string): Promise<ResetClaims | null> {
  try {
    const { payload } = await jwtVerify(token, SECRET, {
      issuer: RESET_ISSUER,
      algorithms: [ALGORITHM],
    });
    return typeof payload.sub === 'string' && typeof payload.old === 'string'
      ? { userId: payload.sub, oldPassword: payload.old }
      : null;
  } catch {
    return null;
  }
}

export function createSecretToken(): string {
  return randomBytes(32).toString('base64url');
}

/**
 * The same token and renewal id always give the same next token, so an answer that got lost can be
 * given again without saving the token itself. The old token alone is not enough.
 */
export function nextSecretToken(token: string, renewalId: string): string {
  return createHmac('sha256', env.AUTH_SECRET)
    .update(`refresh:${renewalId}:${token}`)
    .digest('base64url');
}

/** The tokens are long and random, so a fast hash is enough here. Passwords use argon2. */
export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
