import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

const secrets = vi.hoisted(() => new Map<string, string>());
const stream = vi.hoisted(() => vi.fn<typeof fetch>());
vi.mock('expo-constants', () => ({ default: {} }));
vi.mock('expo/fetch', () => ({ fetch: stream }));
vi.mock('./random-id', () => ({ randomId: () => crypto.randomUUID() }));
vi.mock('./secrets', () => ({
  readSecret: (name: string) => Promise.resolve(secrets.get(name) ?? null),
  saveSecret: (name: string, value: string) => Promise.resolve(void secrets.set(name, value)),
  deleteSecret: (name: string) => Promise.resolve(void secrets.delete(name)),
}));

type Renewal = Readonly<{ refreshToken: string; renewalId: string }>;
type Answer = (renewal: Renewal) => Response;

const refused: Answer = () =>
  Response.json({ error: { code: 'unauthenticated', message: '' } }, { status: 401 });
const renewed =
  (refreshToken: string | null): Answer =>
  () =>
    Response.json({ accessToken: 'access', refreshToken });
const lost: Answer = () => {
  throw new TypeError('Network request failed');
};

const renewals: Renewal[] = [];
let answer: Answer = lost;
const saved = () => secrets.get('refresh-token');

/** A new copy of the module is what the phone has after the app was closed. */
async function openApp() {
  vi.resetModules();
  const { api } = await import('./api');
  const errors = await import('./api-errors');
  return {
    open: () => api.get('work', z.null()),
    openFeed: () => api.open('changes', new AbortController().signal),
    ...errors,
  };
}

beforeEach(() => {
  renewals.length = 0;
  secrets.clear();
  secrets.set('refresh-token', 'first');
  vi.stubGlobal('fetch', (url: string, { body }: { body?: string }) => {
    if (!url.endsWith('auth/app/refresh')) {
      return Promise.resolve(Response.json(null));
    }
    const renewal = JSON.parse(body ?? '') as Renewal;
    renewals.push(renewal);
    // The id must be safe before anything is sent.
    expect(saved()).toBe(`${renewal.refreshToken} ${renewal.renewalId}`);
    return Promise.resolve().then(() => answer(renewal));
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('renewing the login of the app', () => {
  it('repeats the same renewal after a lost answer, also after the app was closed', async () => {
    answer = lost;
    const before = await openApp();
    await expect(before.open()).rejects.toThrow(before.UnreachableError);

    answer = renewed('second');
    await (await openApp()).open();
    expect(renewals).toHaveLength(2);
    expect(renewals[1]).toEqual(renewals[0]);
    expect(saved()).toBe('second');

    answer = renewed('third');
    await (await openApp()).open();
    expect(renewals[2]?.refreshToken).toBe('second');
    expect(renewals[2]?.renewalId).not.toBe(renewals[0]?.renewalId);
    expect(saved()).toBe('third');
  });

  it('signs out only when the server refuses', async () => {
    answer = () => new Response('Bad gateway', { status: 502 });
    const app = await openApp();
    await expect(app.open()).rejects.toThrow(app.UnreachableError);
    expect(saved()).toBeDefined();

    answer = refused;
    await expect(app.open()).rejects.toThrow(app.SignedOutError);
    expect(saved()).toBeUndefined();
  });
});

describe('opening an answer that stays open', () => {
  it('renews the login once, and tells a refusal from a bad connection', async () => {
    answer = renewed('second');
    stream
      .mockResolvedValueOnce(refused({ refreshToken: '', renewalId: '' }))
      .mockResolvedValueOnce(new Response('event: alive'));
    const app = await openApp();
    expect(await new Response(await app.openFeed()).text()).toBe('event: alive');
    expect(stream.mock.lastCall?.[1]?.headers).toMatchObject({ Authorization: 'Bearer access' });
    expect(renewals).toHaveLength(2);

    stream.mockResolvedValueOnce(new Response('Bad gateway', { status: 502 }));
    await expect(app.openFeed()).rejects.toThrow(app.UnreachableError);
    stream.mockImplementation(() => Promise.resolve(refused({ refreshToken: '', renewalId: '' })));
    await expect(app.openFeed()).rejects.toThrow(app.SignedOutError);
  });
});
