import type { CookieOptions, Response } from 'express';
import { env } from '../config/env.js';
import type { IssuedTokens } from './auth.service.js';
import { ACCESS_TOKEN_SECONDS, SESSION_SECONDS } from './tokens.js';

export const ACCESS_COOKIE = 'access';
export const REFRESH_COOKIE = 'refresh';

// Paths as the browser sees them: the web app forwards /api/v1 to this API.
const ACCESS_PATH = '/api/v1';
const REFRESH_PATH = '/api/v1/auth';

const options = (path: string): CookieOptions => ({
  httpOnly: true,
  sameSite: 'lax',
  secure: env.NODE_ENV === 'production',
  path,
});

export function setTokenCookies(response: Response, tokens: IssuedTokens): void {
  response.cookie(ACCESS_COOKIE, tokens.accessToken, {
    ...options(ACCESS_PATH),
    maxAge: ACCESS_TOKEN_SECONDS * 1000,
  });
  if (tokens.refreshToken !== undefined) {
    response.cookie(REFRESH_COOKIE, tokens.refreshToken, {
      ...options(REFRESH_PATH),
      maxAge: SESSION_SECONDS * 1000,
    });
  }
}

export function clearTokenCookies(response: Response): void {
  response.clearCookie(ACCESS_COOKIE, options(ACCESS_PATH));
  response.clearCookie(REFRESH_COOKIE, options(REFRESH_PATH));
}

export function readCookie(request: { cookies?: unknown }, name: string): string | undefined {
  const value = (request.cookies as Record<string, unknown> | undefined)?.[name];
  return typeof value === 'string' && value !== '' ? value : undefined;
}
