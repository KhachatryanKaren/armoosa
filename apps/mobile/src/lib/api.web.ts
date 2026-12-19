import { errorResponseSchema } from '@armoosa/contracts';
import type { z } from 'zod';
import { RefusedError, SignedOutError, UnreachableError } from './api-errors';
import { endRenewal, renewalId } from './renewal.web';

const BASE = '/api/v1/';
const TIMEOUT_MS = 20_000;

/** On the website the login is a cookie that scripts cannot read, so there are no tokens here. */
async function request(path: string, method: string, body?: object): Promise<unknown> {
  let response: Response;
  let content: unknown;
  try {
    response = await fetch(BASE + path, {
      method,
      cache: 'no-store',
      signal: AbortSignal.timeout(TIMEOUT_MS),
      ...(body !== undefined && {
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }),
    });
    const text = await response.text();
    content = text === '' ? null : JSON.parse(text);
  } catch {
    throw new UnreachableError();
  }
  if (response.ok) {
    return content;
  }
  const problem = errorResponseSchema.safeParse(content);
  if (!problem.success || response.status >= 500 || response.status === 429) {
    throw new UnreachableError();
  }
  throw new RefusedError(response.status, problem.data.error.code);
}

let refreshing: Promise<void> | null = null;

async function refresh(): Promise<void> {
  try {
    await request('auth/refresh', 'POST', { renewalId: renewalId() });
    endRenewal();
  } catch (error) {
    if (error instanceof RefusedError) {
      endRenewal();
    }
    throw error;
  }
}

/** Each login can be renewed once, so parallel requests wait for the same renewal. */
const refreshOnce = () =>
  (refreshing ??= refresh().finally(() => {
    refreshing = null;
  }));

const isSignedOut = (error: unknown) => error instanceof RefusedError && error.status === 401;

async function signedRequest(path: string, method: string, body?: object): Promise<unknown> {
  try {
    return await request(path, method, body);
  } catch (error) {
    if (!isSignedOut(error)) {
      throw error;
    }
  }
  try {
    await refreshOnce();
    return await request(path, method, body);
  } catch (error) {
    throw isSignedOut(error) ? new SignedOutError() : error;
  }
}

export const api = {
  get: async <T>(path: string, schema: z.ZodType<T>): Promise<T> =>
    schema.parse(await signedRequest(path, 'GET')),
  send: async (path: string, body: object): Promise<void> => {
    await signedRequest(path, 'POST', body);
  },
};
