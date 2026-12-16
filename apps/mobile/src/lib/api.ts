import {
  appTokensSchema,
  errorResponseSchema,
  type AppTokens,
  type LoginInput,
} from '@armoosa/contracts';
import Constants from 'expo-constants';
import type { z } from 'zod';
import { RefusedError, SignedOutError, UnreachableError } from './api-errors';
import { deleteSecret, readSecret, saveSecret } from './secrets';

const REFRESH_TOKEN = 'refresh-token';
const TIMEOUT_MS = 20_000;

function findApiUrl(): string {
  const configured: unknown = Constants.expoConfig?.extra?.apiUrl;
  if (typeof configured === 'string') {
    return configured;
  }
  // In development the phone reaches the API on the computer that sent it the app.
  const computer = Constants.expoConfig?.hostUri?.split(':')[0] ?? 'localhost';
  return `http://${computer}:4000`;
}

const BASE = `${findApiUrl()}/v1/`;

let accessToken: string | null = null;
let refreshing: Promise<void> | null = null;

async function request(path: string, method: string, body: object | undefined, token?: string) {
  let response: Response;
  let content: unknown;
  try {
    response = await fetch(BASE + path, {
      method,
      credentials: 'omit',
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: {
        ...(body !== undefined && { 'Content-Type': 'application/json' }),
        ...(token !== undefined && { Authorization: `Bearer ${token}` }),
      },
      ...(body !== undefined && { body: JSON.stringify(body) }),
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
  // A proxy in between answers without our shape of an error.
  if (!problem.success || response.status >= 500 || response.status === 429) {
    throw new UnreachableError();
  }
  throw new RefusedError(response.status, problem.data.error.code);
}

async function keep(tokens: AppTokens): Promise<void> {
  if (tokens.refreshToken !== null) {
    await saveSecret(REFRESH_TOKEN, tokens.refreshToken);
  }
  accessToken = tokens.accessToken;
}

async function refresh(): Promise<void> {
  const refreshToken = await readSecret(REFRESH_TOKEN);
  if (refreshToken === null) {
    throw new SignedOutError();
  }
  try {
    await keep(appTokensSchema.parse(await request('auth/app/refresh', 'POST', { refreshToken })));
  } catch (error) {
    if (error instanceof RefusedError) {
      accessToken = null;
      await deleteSecret(REFRESH_TOKEN);
      throw new SignedOutError();
    }
    throw error;
  }
}

/** Each token can be exchanged once, so parallel requests wait for the same exchange. */
const refreshOnce = () =>
  (refreshing ??= refresh().finally(() => {
    refreshing = null;
  }));

async function signedRequest(path: string, method: string, body?: object): Promise<unknown> {
  if (accessToken === null) {
    await refreshOnce();
  }
  const used = accessToken;
  try {
    return await request(path, method, body, used ?? '');
  } catch (error) {
    if (!(error instanceof RefusedError) || error.status !== 401) {
      throw error;
    }
    if (accessToken === used) {
      await refreshOnce();
    }
    try {
      return await request(path, method, body, accessToken ?? '');
    } catch (second) {
      throw second instanceof RefusedError && second.status === 401 ? new SignedOutError() : second;
    }
  }
}

export const api = {
  get: async <T>(path: string, schema: z.ZodType<T>): Promise<T> =>
    schema.parse(await signedRequest(path, 'GET')),
  send: async (path: string, body: object): Promise<void> => {
    await signedRequest(path, 'POST', body);
  },
};

/** Refused with `code_needed` when the person uses two-step login and gave no code. */
export async function signIn(login: LoginInput): Promise<void> {
  await keep(appTokensSchema.parse(await request('auth/app/login', 'POST', login)));
}

export async function signOut(): Promise<void> {
  const refreshToken = await readSecret(REFRESH_TOKEN);
  accessToken = null;
  await deleteSecret(REFRESH_TOKEN);
  if (refreshToken !== null) {
    // Without internet the session on the server ends by itself later.
    await request('auth/app/logout', 'POST', { refreshToken }).catch(() => undefined);
  }
}

export const hasLogin = async (): Promise<boolean> => (await readSecret(REFRESH_TOKEN)) !== null;
