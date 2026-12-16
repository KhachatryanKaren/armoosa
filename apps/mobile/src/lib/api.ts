import {
  appTokensSchema,
  errorResponseSchema,
  type AppTokens,
  type LoginInput,
} from '@armoosa/contracts';
import Constants from 'expo-constants';
import { fetch as streamingFetch } from 'expo/fetch';
import type { z } from 'zod';
import { RefusedError, SignedOutError, UnreachableError } from './api-errors';
import { randomId } from './random-id';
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
  throw toError(response.status, content);
}

function toError(status: number, content: unknown): Error {
  const problem = errorResponseSchema.safeParse(content);
  // A proxy in between answers without our shape of an error.
  return !problem.success || status >= 500 || status === 429
    ? new UnreachableError()
    : new RefusedError(status, problem.data.error.code);
}

/** The normal `fetch` of a phone gives an answer only when it is complete, and this never is. */
async function openStream(path: string, token: string, signal: AbortSignal) {
  const response = await streamingFetch(BASE + path, {
    credentials: 'omit',
    signal,
    headers: { Accept: 'text/event-stream', Authorization: `Bearer ${token}` },
  });
  if (!response.ok || response.body === null) {
    throw toError(response.status, await response.json().catch(() => null));
  }
  return response.body;
}

async function keep(tokens: AppTokens): Promise<void> {
  if (tokens.refreshToken !== null) {
    await saveSecret(REFRESH_TOKEN, tokens.refreshToken);
  }
  accessToken = tokens.accessToken;
}

/** The renewal id follows the token from before a renewal until its answer is saved. */
async function readLogin() {
  const [refreshToken, renewalId] = (await readSecret(REFRESH_TOKEN))?.split(' ') ?? [];
  return refreshToken === undefined ? null : { refreshToken, renewalId };
}

async function refresh(): Promise<void> {
  const login = await readLogin();
  if (login === null) {
    throw new SignedOutError();
  }
  const { refreshToken, renewalId = randomId() } = login;
  if (login.renewalId === undefined) {
    await saveSecret(REFRESH_TOKEN, `${refreshToken} ${renewalId}`);
  }
  try {
    const answer = await request('auth/app/refresh', 'POST', { refreshToken, renewalId });
    await keep(appTokensSchema.parse(answer));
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

/** Asks with the access token, and once more with a new one when it is too old. */
async function signed<T>(ask: (token: string) => Promise<T>): Promise<T> {
  if (accessToken === null) {
    await refreshOnce();
  }
  const used = accessToken;
  try {
    return await ask(used ?? '');
  } catch (error) {
    if (!(error instanceof RefusedError) || error.status !== 401) {
      throw error;
    }
    if (accessToken === used) {
      await refreshOnce();
    }
    try {
      return await ask(accessToken ?? '');
    } catch (second) {
      throw second instanceof RefusedError && second.status === 401 ? new SignedOutError() : second;
    }
  }
}

const signedRequest = (path: string, method: string, body?: object) =>
  signed((token) => request(path, method, body, token));

export const api = {
  get: async <T>(path: string, schema: z.ZodType<T>): Promise<T> =>
    schema.parse(await signedRequest(path, 'GET')),
  send: async (path: string, body: object): Promise<void> => {
    await signedRequest(path, 'POST', body);
  },
  /** An answer that stays open, until `signal` ends it. */
  open: (path: string, signal: AbortSignal): Promise<ReadableStream<Uint8Array>> =>
    signed((token) => openStream(path, token, signal)),
};

/** Refused with `code_needed` when the person uses two-step login and gave no code. */
export async function signIn(login: LoginInput): Promise<void> {
  await keep(appTokensSchema.parse(await request('auth/app/login', 'POST', login)));
}

export async function signOut(): Promise<void> {
  const login = await readLogin();
  accessToken = null;
  await deleteSecret(REFRESH_TOKEN);
  if (login !== null) {
    const { refreshToken } = login;
    // Without internet the session on the server ends by itself later.
    await request('auth/app/logout', 'POST', { refreshToken }).catch(() => undefined);
  }
}

export const hasLogin = async (): Promise<boolean> => (await readSecret(REFRESH_TOKEN)) !== null;
