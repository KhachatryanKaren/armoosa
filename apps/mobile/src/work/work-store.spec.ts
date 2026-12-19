import type { DriverWork } from '@armoosa/contracts';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RefusedError, SignedOutError, UnreachableError } from '../lib/api-errors';
import type { Action } from './actions';
import { WorkStore } from './work-store';

const RUN = '01980000-0000-7000-8000-000000000001';
const emptyWork: DriverWork = {
  today: '2027-01-20',
  timezone: 'America/Los_Angeles',
  noShowWaitMinutes: 5,
  asksOdometer: true,
  unreadMessages: 0,
  noShowReasons: [],
  forms: [],
  runs: [],
};
const action = (number: number, runId = RUN): Action => ({
  id: `01980000-0000-7000-8000-00000000001${number}`,
  runId,
  kind: 'start',
  at: 1000,
  odometer: number,
  signature: null,
});

describe('work store', () => {
  let disk: Map<string, string>;
  let sent: unknown[];
  const send = vi.fn<(path: string, body: object) => Promise<void>>();
  const fetchWork = vi.fn<() => Promise<DriverWork>>();
  const onSignedOut = vi.fn();

  const newStore = () =>
    new WorkStore({
      send,
      fetchWork,
      onSignedOut,
      load: (name, schema) => {
        const saved = disk.get(name);
        return Promise.resolve(saved === undefined ? null : schema.parse(JSON.parse(saved)));
      },
      save: (name, value) => Promise.resolve(void disk.set(name, JSON.stringify(value))),
    });

  beforeEach(() => {
    disk = new Map();
    sent = [];
    vi.resetAllMocks();
    send.mockImplementation((_, body) => {
      sent.push((body as { odometer: number }).odometer);
      return Promise.resolve();
    });
    fetchWork.mockResolvedValue(emptyWork);
  });

  it('keeps actions over a restart without internet, and sends them in order', async () => {
    send.mockRejectedValue(new UnreachableError());
    fetchWork.mockRejectedValue(new UnreachableError());
    const first = newStore();
    await first.open();
    first.add(action(1));
    first.add(action(2));
    await first.sync();
    await first.saved();
    expect(first.getSnapshot()).toMatchObject({ waiting: 2, isOffline: true });

    send.mockImplementation((_, body) => {
      sent.push((body as { odometer: number }).odometer);
      return Promise.resolve();
    });
    fetchWork.mockResolvedValue(emptyWork);
    const second = newStore();
    await second.open();
    expect(sent).toEqual([1, 2]);
    expect(second.getSnapshot()).toMatchObject({ waiting: 0, isOffline: false, work: emptyWork });
    await second.saved();
    expect(disk.get('actions')).toBe('[]');
  });

  it('sends what was added while it was sending', async () => {
    const store = newStore();
    await store.open();
    store.add(action(1));
    store.add(action(2));
    await store.sync();
    store.add(action(3));
    await store.sync();
    expect(sent).toEqual([1, 2, 3]);
    expect(store.getSnapshot().waiting).toBe(0);
  });

  it('tells the driver what the server refused, and goes on with the rest', async () => {
    const other = '01980000-0000-7000-8000-000000000002';
    send.mockRejectedValueOnce(new RefusedError(409, 'run_closed'));
    const store = newStore();
    await store.open();
    store.add(action(1));
    store.add(action(2, other));
    await store.sync();
    expect(sent).toEqual([2]);
    expect(store.getSnapshot().refusals).toEqual([{ action: action(1), code: 'run_closed' }]);
    store.dismiss(action(1).id);
    expect(store.getSnapshot().refusals).toEqual([]);
  });

  it('shows changes of the office until the driver confirms them, also after a restart', async () => {
    const day = (vehicleName: string): DriverWork => ({
      ...emptyWork,
      runs: [
        {
          id: RUN,
          name: 'North',
          serviceDate: emptyWork.today,
          startTime: '08:00',
          endTime: '16:00',
          breaks: [],
          garageName: null,
          vehicleName,
          vehicleHasLift: false,
          vehicleId: null,
          inspected: [],
          needsCheck: false,
          isUnsafe: false,
          version: vehicleName,
          readVersion: null,
          notes: null,
          shift: null,
          trips: [],
        },
      ],
    });
    const kinds = (store: WorkStore) => store.getSnapshot().changes.map(({ kind }) => kind);
    fetchWork.mockResolvedValue(day('Van 1'));
    const first = newStore();
    await first.open();
    expect(kinds(first)).toEqual([]);

    expect(send).toHaveBeenCalledWith(`driver/runs/${RUN}/read`, { version: 'Van 1' });
    send.mockClear();

    fetchWork.mockResolvedValue(day('Van 2'));
    await first.sync();
    await first.sync();
    expect(send).not.toHaveBeenCalled();
    await first.saved();
    expect(kinds(first)).toEqual(['run-changed']);

    const second = newStore();
    await second.open();
    expect(kinds(second)).toEqual(['run-changed']);
    second.confirmPlan();
    expect(kinds(second)).toEqual([]);
    await second.sync();
    expect(send).toHaveBeenCalledWith(`driver/runs/${RUN}/read`, { version: 'Van 2' });

    // The office knows it now, so it is not sent again.
    send.mockClear();
    const [known] = day('Van 2').runs;
    fetchWork.mockResolvedValue({
      ...emptyWork,
      runs: known === undefined ? [] : [{ ...known, readVersion: 'Van 2' }],
    });
    await second.sync();
    expect(send).not.toHaveBeenCalled();
    await second.saved();
    const third = newStore();
    await third.open();
    expect(kinds(third)).toEqual([]);
  });

  it('keeps everything when the login has ended', async () => {
    send.mockRejectedValue(new SignedOutError());
    const store = newStore();
    await store.open();
    store.add(action(1));
    await store.sync();
    expect(onSignedOut).toHaveBeenCalled();
    expect(store.getSnapshot().waiting).toBe(1);
  });

  it('shows why the server gives no work', async () => {
    fetchWork.mockRejectedValue(new RefusedError(403, 'driver_not_connected'));
    const store = newStore();
    await store.open();
    expect(store.getSnapshot()).toMatchObject({
      problem: 'driver_not_connected',
      isOffline: false,
    });
  });
});
