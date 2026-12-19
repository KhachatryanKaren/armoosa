import type { DriverRun, DriverTrip, DriverWork } from '@armoosa/contracts';
import { describe, expect, it } from 'vitest';
import { planChanges } from './plan-changes';

const TODAY = '2027-01-20';
const TOMORROW = '2027-01-21';
const YESTERDAY = '2027-01-19';

const trip = (id: string, values: Partial<DriverTrip> = {}): DriverTrip => ({
  id,
  number: 1,
  status: 'ASSIGNED',
  passengerName: id,
  passengerPhone: null,
  passengerAlert: null,
  pickupAt: '2027-01-20T17:00:00.000Z',
  pickupUntil: null,
  appointmentAt: null,
  pickup: { label: 'Home', address: '1 Main St' },
  stops: [],
  dropoff: { label: null, address: '2 Oak Ave' },
  levelOfService: 'Ambulatory',
  escorts: 0,
  careAttendants: 0,
  notes: null,
  arrivedAt: null,
  pickupOdometer: null,
  dropoffOdometer: null,
  ...values,
});
const run = (
  id: string,
  trips: DriverTrip[],
  values: Partial<Omit<DriverRun, 'trips'>> = {},
): DriverRun => ({
  id,
  name: id,
  serviceDate: TODAY,
  startTime: '08:00',
  endTime: '16:00',
  breaks: [],
  garageName: null,
  vehicleName: 'Van 1',
  vehicleHasLift: true,
  vehicleId: null,
  inspected: [],
  needsCheck: false,
  isUnsafe: false,
  version: 'first',
  readVersion: null,
  notes: null,
  shift: null,
  trips,
  ...values,
});
const work = (...runs: DriverRun[]): DriverWork => ({
  today: TODAY,
  timezone: 'America/Los_Angeles',
  noShowWaitMinutes: 5,
  asksOdometer: true,
  unreadMessages: 0,
  noShowReasons: [],
  forms: [],
  runs,
});
const shift = { startedAt: '', endedAt: null, startOdometer: null, inspected: [] };

/** `kind id fields` of every change. */
const changes = (seen: DriverWork, now: DriverWork) =>
  planChanges(seen, now).map((change) =>
    [
      change.kind,
      'run' in change ? change.run.id : change.trip.id,
      ...('fields' in change ? change.fields : []),
    ].join(' '),
  );

describe('changes of the plan', () => {
  it('finds new, cancelled and lost trips, and nothing when they come back', () => {
    const seen = work(run('north', [trip('a'), trip('b'), trip('c')]));
    const now = work(run('north', [trip('a'), trip('b', { status: 'LATE_CANCEL' }), trip('d')]));
    expect(changes(seen, now)).toEqual(['trip-cancelled b', 'trip-added d', 'trip-removed c']);
    expect(changes(seen, seen)).toEqual([]);
  });

  it('names what is different in a trip and a run', () => {
    const seen = work(run('north', [trip('a')]));
    const now = work(
      run(
        'north',
        [
          trip('a', {
            passengerName: 'Other',
            pickupAt: '2027-01-20T18:00:00.000Z',
            dropoff: { label: null, address: '9 Elm St' },
            passengerAlert: 'Uses oxygen',
          }),
        ],
        { vehicleName: 'Van 2', endTime: '17:00', breaks: ['12:00-12:30'], garageName: 'Main' },
      ),
    );
    expect(changes(seen, now)).toEqual([
      'run-changed north time breaks garage vehicle',
      'trip-changed a passenger time dropoff notes',
    ]);
  });

  it('ignores what the driver did, and finished trips', () => {
    const seen = work(run('north', [trip('a'), trip('b')]));
    const now = work(
      run(
        'north',
        [
          trip('a', { status: 'ARRIVED', arrivedAt: '2027-01-20T17:00:00.000Z' }),
          trip('b', { status: 'COMPLETED', notes: 'Corrected' }),
          trip('c', { status: 'COMPLETED' }),
        ],
        { shift },
      ),
    );
    expect(changes(seen, now)).toEqual([]);
  });

  it('names a new or lost run once, without its trips', () => {
    const seen = work(run('north', [trip('a')]));
    const now = work(run('south', [trip('b'), trip('c')]));
    expect(changes(seen, now)).toEqual(['run-removed north', 'run-added south']);
  });

  it('waits with the next days until they are today', () => {
    const seen = work(run('next', [trip('a')], { serviceDate: TOMORROW }));
    const now = work(run('next', [trip('b')], { serviceDate: TOMORROW }));
    expect(changes(seen, now)).toEqual([]);
    expect(changes(seen, { ...now, today: TOMORROW })).toEqual(['trip-added b', 'trip-removed a']);
  });

  it('sees a trip that moves to another day, and back', () => {
    const today = work(run('north', [trip('a')]), run('next', [], { serviceDate: TOMORROW }));
    const later = work(run('north', []), run('next', [trip('a')], { serviceDate: TOMORROW }));
    expect(changes(today, later)).toEqual(['trip-removed a']);
    expect(changes(later, today)).toEqual(['trip-added a']);
  });

  it('follows a night shift, and is quiet when it ends', () => {
    const night = (trips: DriverTrip[]) => run('night', trips, { serviceDate: YESTERDAY, shift });
    const seen = work(night([trip('a')]));
    expect(changes(seen, work(night([trip('a'), trip('b')])))).toEqual(['trip-added b']);
    expect(changes(seen, work())).toEqual([]);
  });
});
