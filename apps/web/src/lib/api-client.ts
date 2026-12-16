import { errorResponseSchema } from '@armoosa/contracts';
import { endRenewal, renewalId } from '@armoosa/mobile/renewal';
import type { z } from 'zod';
import { BROWSER_API_PATH } from './api-url';

// Covers the first request after the development database was asleep.
const REQUEST_TIMEOUT_MS = 20_000;

/** `code` comes from the API, or is `unreachable` / `unexpected_answer`. */
export class ApiError extends Error {
  override readonly name = 'ApiError';

  constructor(
    readonly code: string,
    readonly status?: number,
    readonly fields: Readonly<Record<string, string>> = {},
    options?: ErrorOptions,
  ) {
    super(`API request failed: ${code}`, options);
  }
}

/** The problem is shown next to its field, so the form needs no second message. */
export const namesFields = (error: unknown): boolean =>
  error instanceof ApiError && Object.keys(error.fields).length > 0;

type Method = 'GET' | 'POST' | 'PUT' | 'DELETE';

async function call(method: Method, path: string, body?: unknown): Promise<Response> {
  try {
    return await fetch(`${BROWSER_API_PATH}${path}`, {
      method,
      cache: 'no-store',
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      ...(body !== undefined && {
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }),
    });
  } catch (cause) {
    throw new ApiError('unreachable', undefined, undefined, { cause });
  }
}

let refreshing: Promise<boolean> | undefined;

async function refresh(): Promise<boolean> {
  const response = await call('POST', '/auth/refresh', { renewalId: renewalId() });
  // After any other answer nobody knows if the login was renewed, so the id stays.
  if (response.ok || response.status === 401) {
    endRenewal();
  }
  return response.ok;
}

/** Requests that fail together share one refresh. */
function refreshLogin(): Promise<boolean> {
  refreshing ??= refresh().finally(() => (refreshing = undefined));
  return refreshing;
}

async function request(method: Method, path: string, body?: unknown): Promise<Response> {
  let response = await call(method, path, body);
  const code = response.ok ? undefined : await errorOf(response);
  if (code?.code === 'unauthenticated' && (await refreshLogin())) {
    response = await call(method, path, body);
    if (!response.ok) {
      throw await errorOf(response);
    }
  } else if (code !== undefined) {
    throw code;
  }
  return response;
}

async function errorOf(response: Response): Promise<ApiError> {
  const body: unknown = await response.json().catch(() => undefined);
  const parsed = errorResponseSchema.safeParse(body);
  return parsed.success
    ? new ApiError(parsed.data.error.code, response.status, parsed.data.error.fields)
    : new ApiError('unexpected_answer', response.status);
}

async function read<T>(response: Response, schema: z.ZodType<T>): Promise<T> {
  const body: unknown = await response.json().catch(() => undefined);
  const result = schema.safeParse(body);
  if (!result.success) {
    throw new ApiError('unexpected_answer', response.status, undefined, { cause: result.error });
  }
  return result.data;
}

/** Calls the API from the browser. Every answer is checked against its shared schema. */
export const api = {
  get: async <T>(path: string, schema: z.ZodType<T>): Promise<T> =>
    read(await request('GET', path), schema),

  /** For writes whose answer is needed. */
  submit: async <T>(
    method: 'POST' | 'PUT',
    path: string,
    body: unknown,
    schema: z.ZodType<T>,
  ): Promise<T> => read(await request(method, path, body), schema),

  send: async (method: 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown): Promise<void> => {
    await request(method, path, body);
  },
};
