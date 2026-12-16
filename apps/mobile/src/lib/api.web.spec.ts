import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { UnreachableError } from './api-errors';
import { api } from './api.web';

const storage = new Map<string, string>();
const renewals: unknown[] = [];
let signedIn = false;
let renewalStatus = 204;

const open = () => api.get('work', z.null());

beforeEach(() => {
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => void storage.set(key, value),
    removeItem: (key: string) => void storage.delete(key),
  });
  vi.stubGlobal('fetch', (url: string, { body }: { body?: string }) => {
    if (url.endsWith('auth/refresh')) {
      renewals.push(JSON.parse(body ?? ''));
      signedIn = renewalStatus === 204;
      return Promise.resolve(new Response(null, { status: renewalStatus }));
    }
    return Promise.resolve(
      signedIn
        ? Response.json(null)
        : Response.json({ error: { code: 'unauthenticated', message: '' } }, { status: 401 }),
    );
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('renewing the login on the website', () => {
  it('keeps the id until the API has answered', async () => {
    renewalStatus = 502;
    await expect(open()).rejects.toThrow(UnreachableError);
    renewalStatus = 204;
    await open();
    expect(renewals[1]).toEqual(renewals[0]);
    expect(storage.size).toBe(0);

    signedIn = false;
    await open();
    expect(renewals).toHaveLength(3);
    expect(renewals[2]).not.toEqual(renewals[0]);
  });
});
