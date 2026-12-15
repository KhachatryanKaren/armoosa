import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RefusedError, UnreachableError } from '../lib/api-errors';
import { PositionStore } from './position-store';
import { isWorthSaving, metersBetween, nextBatch, thinOut, type Position } from './positions';

const RUN = '01980000-0000-7000-8000-000000000001';
const OTHER_RUN = '01980000-0000-7000-8000-000000000002';
const NOW = Date.parse('2027-01-20T18:00:00Z');
const MINUTE = 60_000;
/** One minute of driving between two numbers, about 1.1 km. */
const position = (number: number, change: Partial<Position> = {}): Position => ({
  id: `01980000-0000-7000-8000-${String(number).padStart(12, '0')}`,
  runId: RUN,
  at: NOW - (100 - number) * MINUTE,
  latitude: 34 + number / 100,
  longitude: -118.25,
  accuracy: 10,
  ...change,
});

describe('positions', () => {
  it('measures the way between two places', () => {
    const glendale = { latitude: 34.1425, longitude: -118.2551 };
    const burbank = { latitude: 34.1808, longitude: -118.309 };
    expect(metersBetween(glendale, burbank)).toBeGreaterThan(6_400);
    expect(metersBetween(glendale, burbank)).toBeLessThan(6_700);
  });

  it('saves a moving phone every 30 seconds and a standing one every 5 minutes', () => {
    const last = position(1);
    const after = (seconds: number, latitude = last.latitude) =>
      isWorthSaving(last, position(2, { at: last.at + seconds * 1000, latitude }));
    expect(after(10, 34.05)).toBe(false);
    expect(after(30, 34.05)).toBe(true);
    expect(after(30)).toBe(false);
    expect(after(300)).toBe(true);
    expect(isWorthSaving(null, last)).toBe(true);
    expect(isWorthSaving(last, { ...last, runId: OTHER_RUN })).toBe(true);
  });

  it('keeps the start and the end of a long way without internet', () => {
    const long = Array.from({ length: 3001 }, (_, index) => position(index));
    const thin = thinOut(long);
    expect(thin).toHaveLength(1501);
    expect([thin[0], thin.at(-1)]).toEqual([long[0], long[3000]]);
    expect(thinOut(thin)).toBe(thin);
  });

  it('never sends an age below zero, for example after a change of the clock', () => {
    const { body } = nextBatch([position(1, { at: NOW + MINUTE })], RUN, NOW);
    expect(body).toMatchObject({ positions: [{ secondsAgo: 0 }] });
  });
});

describe('position store', () => {
  let disk: Map<string, string>;
  const send = vi.fn<(path: string, body: object) => Promise<void>>();
  const newStore = () =>
    new PositionStore({
      send,
      load: (name, schema) => {
        const saved = disk.get(name);
        return Promise.resolve(saved === undefined ? null : schema.parse(JSON.parse(saved)));
      },
      save: (name, value) => Promise.resolve(void disk.set(name, JSON.stringify(value))),
    });
  const sentSizes = () =>
    send.mock.calls.map(([, body]) => (body as { positions: object[] }).positions.length);

  beforeEach(() => {
    vi.useFakeTimers({ now: NOW });
    disk = new Map();
    send.mockReset();
    send.mockResolvedValue();
  });

  it('keeps positions over a restart without internet', async () => {
    send.mockRejectedValue(new UnreachableError());
    const first = newStore();
    expect(await first.add([position(1), position(2)])).toBe(true);
    await first.sync();

    send.mockResolvedValue();
    const second = newStore();
    expect(await second.isEmpty()).toBe(false);
    // The last one before the restart still counts, so this one is too early.
    expect(await second.add([position(3, { at: position(2).at + 1000 })])).toBe(false);
    await second.sync();
    expect(send).toHaveBeenLastCalledWith(`driver/runs/${RUN}/positions`, {
      positions: [
        expect.objectContaining({ id: position(1).id, secondsAgo: 99 * 60 }),
        expect.objectContaining({ id: position(2).id, secondsAgo: 98 * 60 }),
      ],
    });
    expect(disk.get('positions')).toBe('[]');
  });

  it('sends a long way in parts', async () => {
    const store = newStore();
    await store.add(Array.from({ length: 450 }, (_, index) => position(index)));
    await store.sync();
    expect(sentSizes()).toEqual([200, 200, 50]);
    expect(await store.isEmpty()).toBe(true);
  });

  it('keeps what arrives while it is sending', async () => {
    const store = newStore();
    await store.add([position(1)]);
    send.mockImplementationOnce(async () => void (await store.add([position(2)])));
    await store.sync();
    expect(sentSizes()).toEqual([1, 1]);
    expect(await store.isEmpty()).toBe(true);
  });

  it('waits when the server does not know the shift yet, and goes on with another run', async () => {
    send.mockRejectedValueOnce(new RefusedError(409, 'shift_not_started'));
    const store = newStore();
    await store.add([position(1), position(2, { runId: OTHER_RUN })]);
    await store.sync();
    expect(sentSizes()).toEqual([1, 1]);
    expect(await store.isEmpty()).toBe(false);
    await store.sync();
    expect(await store.isEmpty()).toBe(true);
  });

  it('forgets what is too old for the server, and refuses impossible values', async () => {
    const store = newStore();
    await store.add([position(1, { at: NOW - 73 * 60 * MINUTE })]);
    await store.add([position(2, { latitude: 120 })]);
    await store.sync();
    expect(send).not.toHaveBeenCalled();
    expect(disk.get('positions')).toBe('[]');
  });
});
