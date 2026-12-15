import { MOST_RECORDING_MS } from '@armoosa/domain';
import { z } from 'zod';
import { accountSchema, storageName, type Account } from '../lib/account';
import { api } from '../lib/api';
import { randomId } from '../lib/random-id';
import { forget, load, save } from '../lib/storage';
import { PositionStore } from './position-store';
import { listen, startTracking, stopTracking, type Found, type TrackingStatus } from './tracking';

/** Saved, because the phone can start the app in the background without any screen. */
const RECORDING = 'recording';

const recordingSchema = z.object({
  account: accountSchema,
  runId: z.uuid(),
  startedAt: z.number(),
});
export type Recording = z.infer<typeof recordingSchema>;

let active: Recording | null = null;
let status: TrackingStatus | null = null;
let askedForRun: string | null = null;
/** A phone first answers with the last place it knows, which can be hours old. */
let freshFrom = 0;
let changing: Promise<void> = Promise.resolve();
let beforeSending: (() => Promise<void>) | null = null;
let opened: { readonly name: string; readonly store: PositionStore } | null = null;
const listeners = new Set<() => void>();

const isOver = ({ startedAt }: Recording) => Date.now() > startedAt + MOST_RECORDING_MS;

function storeOf(account: Account): PositionStore {
  const name = storageName(account, '');
  if (opened?.name !== name) {
    const store = new PositionStore({
      send: (path, body) => api.send(`companies/${account.companyId}/${path}`, body),
      load: (key, schema) => load(storageName(account, key), schema),
      save: (key, value) => save(storageName(account, key), value),
    });
    opened = { name, store };
  }
  return opened.store;
}

function show(next: TrackingStatus | null): void {
  status = next;
  listeners.forEach((listener) => listener());
}

async function receive(found: readonly Found[]): Promise<void> {
  active ??= await load(RECORDING, recordingSchema);
  if (active === null || isOver(active)) {
    await record(null);
    return;
  }
  const { account, runId } = active;
  const store = storeOf(account);
  const isNew = await store.add(
    found
      .filter(({ at }) => at >= freshFrom)
      .map((position) => ({ ...position, id: randomId(), runId })),
  );
  if (isNew) {
    await beforeSending?.();
    await store.sync();
  }
}

listen({ onFound: receive, onRefused: () => show('refused') });

async function change(next: Recording | null): Promise<void> {
  if (next === null || isOver(next)) {
    active = null;
    show(null);
    await forget(RECORDING);
    await stopTracking();
    return;
  }
  await save(RECORDING, next);
  active = next;
  // Android starts it only while the app is open, so a running one is never started again.
  if (status !== 'on') {
    if (status === null) {
      freshFrom = Date.now();
    }
    const asks = askedForRun !== next.runId;
    askedForRun = next.runId;
    show(await startTracking(asks).catch(() => 'refused' as const));
  }
}

/** Records this shift from now on, or nothing. Changes wait for each other. */
export function record(next: Recording | null): Promise<void> {
  const result = changing.then(() => change(next));
  changing = result.catch(() => undefined);
  return result;
}

/** `null` while nothing is recorded. */
export const recordingStatus = {
  get: (): TrackingStatus | null => status,
  subscribe: (listener: () => void): (() => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
};

/** Steps go first, because the server takes positions only after the start of the shift. */
export function sendFirst(send: (() => Promise<void>) | null): void {
  beforeSending = send;
}

export const sendPositions = (account: Account): Promise<void> => storeOf(account).sync();

/** Whether positions still wait here after the recording has ended. */
export async function endRecording(account: Account): Promise<boolean> {
  await record(null);
  const waits = !(await storeOf(account).isEmpty());
  opened = null;
  return waits;
}
