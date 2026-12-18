import {
  driverStepSchema,
  finishShiftSchema,
  inspectVehicleSchema,
  shiftStepSchema,
  type DriverWork,
} from '@armoosa/contracts';
import { describe, expect, it } from 'vitest';
import {
  actionSchema,
  refuse,
  toRequest,
  withActions,
  type Action,
  type StepAction,
} from './actions';

const id = (number: number) => `01980000-0000-7000-8000-${String(number).padStart(12, '0')}`;
const RUN = id(1);
const TRIP = id(2);
const VAN = id(5);
const AT = Date.parse('2027-01-20T17:00:00Z');

const work: DriverWork = {
  today: '2027-01-20',
  timezone: 'America/Los_Angeles',
  noShowWaitMinutes: 5,
  asksOdometer: true,
  unreadMessages: 0,
  noShowReasons: [],
  forms: [],
  runs: [
    {
      id: RUN,
      name: 'Morning',
      serviceDate: '2027-01-20',
      startTime: '08:00',
      endTime: '16:00',
      breaks: [],
      garageName: null,
      vehicleName: 'V-1',
      vehicleHasLift: true,
      vehicleId: VAN,
      inspected: [],
      needsCheck: true,
      isUnsafe: false,
      version: 'first',
      readVersion: null,
      notes: null,
      shift: null,
      trips: [2, 3].map((number) => ({
        id: id(number),
        number,
        status: 'ASSIGNED',
        passengerName: 'Rose Stone',
        passengerPhone: null,
        passengerAlert: null,
        pickupAt: null,
        pickupUntil: null,
        appointmentAt: null,
        pickup: { label: null, address: '1 Main St' },
        stops: [],
        dropoff: { label: null, address: '2 Oak Ave' },
        levelOfService: 'Ambulatory',
        escorts: 0,
        careAttendants: 0,
        notes: null,
        arrivedAt: null,
        pickupOdometer: null,
        dropoffOdometer: null,
      })),
    },
  ],
};

const shift = (number: number, kind: 'start' | 'finish', at = AT): Action => ({
  id: id(number),
  runId: RUN,
  kind,
  at,
  odometer: 1000,
  signature: null,
});
const step = (number: number, change: Partial<StepAction> = {}): StepAction => ({
  id: id(number),
  runId: RUN,
  tripId: TRIP,
  kind: 'step',
  at: AT,
  from: 'ASSIGNED',
  to: 'EN_ROUTE',
  noShowReasonId: null,
  note: null,
  calledAt: null,
  location: null,
  signature: null,
  unsignedReason: null,
  odometer: null,
  ...change,
});

describe('work without internet', () => {
  it('shows the steps that wait to be sent', () => {
    const [run] = withActions(work, [
      shift(10, 'start'),
      step(11),
      step(12, { from: 'EN_ROUTE', to: 'ARRIVED', at: AT + 60_000 }),
    ]).runs;
    expect(run?.shift).toMatchObject({ endedAt: null, startOdometer: 1000 });
    expect(run?.trips.map(({ status }) => status)).toEqual(['ARRIVED', 'ASSIGNED']);
    expect(run?.trips[0]?.arrivedAt).toBe('2027-01-20T17:01:00.000Z');
    expect(work.runs[0]?.shift).toBeNull();
  });

  it('does not repeat a step that the server has already', () => {
    const known = withActions(work, [step(11)]);
    expect(withActions(known, [step(11)])).toEqual(known);
  });

  it('measures the age when the request is sent, and the API accepts it', () => {
    const late = step(11, { to: 'NO_SHOW', noShowReasonId: id(9), calledAt: AT + 30_000 });
    const { path, body } = toRequest(late, AT + 90_000);
    expect(path).toBe(`driver/trips/${TRIP}/step`);
    expect(driverStepSchema.parse(body)).toMatchObject({
      requestId: late.id,
      secondsAgo: 90,
      calledSecondsAgo: 60,
    });
    const start = toRequest(shift(10, 'start'), AT - 5000);
    // The clock of the phone was set back.
    expect(shiftStepSchema.parse(start.body)).toEqual({ secondsAgo: 0, odometer: 1000 });
  });

  it('remembers the check of the vehicle, and nothing depends on it', () => {
    const inspect: Action = {
      id: id(15),
      runId: RUN,
      kind: 'inspect',
      at: AT,
      phase: 'BEFORE',
      defects: ['HORN'],
      ownDefects: [],
      vehicleId: VAN,
      note: 'Silent',
      isSafe: true,
    };
    const [run] = withActions(work, [shift(10, 'start'), inspect, inspect]).runs;
    expect(run?.shift?.inspected).toEqual(['BEFORE']);
    const { path, body } = toRequest(inspect, AT + 5000);
    expect(path).toBe(`driver/runs/${RUN}/inspection`);
    expect(inspectVehicleSchema.parse(body)).toMatchObject({ secondsAgo: 5, defects: ['HORN'] });
    expect(refuse([inspect, step(11)], inspect, 'x').waiting).toEqual([step(11)]);
  });

  it('checks the vehicle before the start, and only the planned one counts', () => {
    // Saved by an older version of the app.
    const old = actionSchema.parse({
      id: id(15),
      runId: RUN,
      kind: 'inspect',
      at: AT,
      phase: 'BEFORE',
      defects: [],
      note: null,
      isSafe: true,
    });
    const [checked] = withActions(work, [old]).runs;
    expect(checked).toMatchObject({ inspected: ['BEFORE'], isUnsafe: false, shift: null });
    const [started] = withActions(work, [old, shift(10, 'start')]).runs;
    expect(started?.shift?.inspected).toEqual(['BEFORE']);

    const unsafe = { ...old, vehicleId: VAN, isSafe: false, ownDefects: ['Oxygen'] } as Action;
    expect(withActions(work, [unsafe]).runs[0]?.isUnsafe).toBe(true);
    const other = { ...unsafe, vehicleId: id(6) } as Action;
    expect(withActions(work, [other]).runs).toEqual(work.runs);
  });

  it('sends the odometer and the signatures, and shows the readings at once', () => {
    const pickup = step(11, { from: 'ARRIVED', to: 'ON_BOARD', odometer: 1005 });
    expect(driverStepSchema.parse(toRequest(pickup, AT).body).odometer).toBe(1005);
    const unsignedReason = 'Passenger refused to sign';
    const end = step(12, { from: 'ON_BOARD', to: 'COMPLETED', odometer: 1017, unsignedReason });
    expect(driverStepSchema.parse(toRequest(end, AT).body)).toMatchObject({ unsignedReason });
    const ride = [step(8), step(9, { from: 'EN_ROUTE', to: 'ARRIVED' }), pickup, end];
    expect(withActions(work, ride).runs[0]?.trips[0]).toMatchObject({
      status: 'COMPLETED',
      pickupOdometer: 1005,
      dropoffOdometer: 1017,
    });

    const finish = { ...shift(14, 'finish'), signature: 'M1 1L2 2' } as Action;
    expect(finishShiftSchema.parse(toRequest(finish, AT).body).signature).toBe('M1 1L2 2');
  });

  it('reads the steps that an older version of the app has saved', () => {
    const oldStep = Object.fromEntries(
      Object.entries(step(11)).filter(([name]) => !['unsignedReason', 'odometer'].includes(name)),
    );
    expect(actionSchema.parse(oldStep)).toEqual(step(11));
    const { id: finishId, runId, at } = shift(14, 'finish');
    const oldFinish = { id: finishId, runId, at, kind: 'finish', odometer: null };
    expect(actionSchema.parse(oldFinish)).toMatchObject({ signature: null });
  });

  it('gives up the later steps of the same trip, and nothing else', () => {
    const actions = [
      step(11),
      step(12, { from: 'EN_ROUTE', to: 'ARRIVED' }),
      step(13, { tripId: id(3) }),
      shift(14, 'finish'),
    ];
    const result = refuse(actions, step(11), 'changed_meanwhile');
    expect(result.waiting.map((action) => action.id)).toEqual([id(13), id(14)]);
    expect(result.refusals.map(({ action, code }) => [action.id, code])).toEqual([
      [id(11), 'changed_meanwhile'],
      [id(12), 'changed_meanwhile'],
    ]);
    expect(refuse(actions, shift(10, 'start'), 'not_found').waiting).toEqual([]);
  });
});
