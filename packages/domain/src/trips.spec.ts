import { describe, expect, it } from 'vitest';
import {
  assignmentBlockers,
  authorizationProblem,
  cancelStatus,
  isFinished,
  isLate,
  minutesLate,
  nextSteps,
  realTimeProblems,
  runWarnings,
  TRIP_STATUSES,
  tripsFit,
  type PlannedTrip,
  type RunFacts,
  type VehicleFacts,
} from './trips.js';

const at = (time: string) => new Date(`2026-12-15T${time}:00Z`);

const vehicle: VehicleFacts = {
  status: 'ACTIVE',
  ambulatorySeats: 2,
  wheelchairPositions: 1,
  stretcherPositions: 0,
  hasLift: true,
  documentDates: ['2027-01-01', null],
};
const run: RunFacts = {
  serviceDate: '2026-12-15',
  status: 'PLANNED',
  attendants: 0,
  startsAt: at('08:00'),
  endsAt: at('16:00'),
  breaks: [],
  vehicle,
  driver: { status: 'ACTIVE', licenseExpiresOn: '2027-01-01' },
};
const trip = (change: Partial<PlannedTrip> = {}): PlannedTrip & { serviceDate: string } => ({
  serviceDate: '2026-12-15',
  pickupAt: at('09:00'),
  appointmentAt: at('10:00'),
  stopMinutes: 0,
  positionType: 'AMBULATORY',
  capacityUnits: 1,
  requiresLift: false,
  escorts: 0,
  careAttendants: 0,
  ...change,
});
const wheelchair = { positionType: 'WHEELCHAIR', requiresLift: true } as const;

describe('trip steps', () => {
  it('always ends in a finished status', () => {
    for (const status of TRIP_STATUSES) {
      const seen = new Set([status]);
      for (const step of seen) nextSteps(step).forEach((next) => seen.add(next));
      expect([...seen].some(isFinished), status).toBe(true);
    }
  });

  it('cannot cancel with a passenger on board or change a finished trip', () => {
    expect(nextSteps('ON_BOARD')).toEqual(['COMPLETED']);
    expect(nextSteps('COMPLETED')).toEqual([]);
  });

  it('decides when a cancellation is late', () => {
    const pickup = new Date('2026-12-16T09:00:00Z');
    expect(cancelStatus(pickup, 24, at('08:59'))).toBe('CANCELLED');
    expect(cancelStatus(pickup, 24, at('09:01'))).toBe('LATE_CANCEL');
    expect(cancelStatus(null, 24, at('09:01'))).toBe('CANCELLED');
  });

  it('is late only while the passenger is waiting', () => {
    const waiting = { status: 'ASSIGNED', pickupUntil: at('09:15') } as const;
    expect(isLate(waiting, 15, at('09:30'))).toBe(false);
    expect(isLate(waiting, 15, at('09:31'))).toBe(true);
    expect(isLate({ ...waiting, status: 'ON_BOARD' }, 15, at('12:00'))).toBe(false);
    expect(isLate({ ...waiting, pickupUntil: null }, 15, at('12:00'))).toBe(false);
    expect(minutesLate(at('09:15'), at('09:30'), 15)).toBe(0);
    expect(minutesLate(at('09:15'), at('09:31'), 15)).toBe(16);
    expect(minutesLate(at('09:15'), at('08:00'), 0)).toBe(0);
  });
});

describe('assignment', () => {
  it('accepts a trip that fits', () => {
    expect(assignmentBlockers(trip(wheelchair), run)).toEqual([]);
    expect(assignmentBlockers(trip(), { ...run, vehicle: null, driver: null })).toEqual([]);
  });

  it.each([
    ['other_day', trip(), { ...run, serviceDate: '2026-12-16' }],
    ['run_closed', trip(), { ...run, status: 'FINISHED' }],
    ['vehicle_not_active', trip(), { ...run, vehicle: { ...vehicle, status: 'RETIRED' } }],
    [
      'driver_not_active',
      trip(),
      { ...run, driver: { status: 'INACTIVE', licenseExpiresOn: null } },
    ],
    ['needs_lift', trip(wheelchair), { ...run, vehicle: { ...vehicle, hasLift: false } }],
    ['does_not_fit', trip({ positionType: 'STRETCHER' }), run],
    ['does_not_fit', trip({ escorts: 1, careAttendants: 1 }), run],
    ['does_not_fit', trip({ escorts: 1 }), { ...run, attendants: 1 }],
  ])('refuses: %s', (blocker, planned, target) => {
    expect(assignmentBlockers(planned, target)).toEqual([blocker]);
  });

  it('counts people only while their rides overlap', () => {
    const first = trip(wheelchair);
    const overlapping = trip({ ...wheelchair, pickupAt: at('09:30'), appointmentAt: at('11:00') });
    const later = trip({ ...wheelchair, pickupAt: at('10:00'), appointmentAt: null });
    expect(tripsFit([first, later], vehicle, 0)).toBe(true);
    expect(tripsFit([first, overlapping], vehicle, 0)).toBe(false);
  });

  it('keeps the place taken while the passenger is at a stop on the way', () => {
    const noAppointment = { ...wheelchair, appointmentAt: null };
    const later = trip({ ...noAppointment, pickupAt: at('10:10') });
    expect(tripsFit([trip(noAppointment), later], vehicle, 0)).toBe(true);
    expect(tripsFit([trip({ ...noAppointment, stopMinutes: 15 }), later], vehicle, 0)).toBe(false);
  });

  it('warns about a run without stopping it', () => {
    expect(runWarnings(run, [trip()])).toEqual([]);
    expect(
      runWarnings(
        {
          ...run,
          vehicle: { ...vehicle, documentDates: ['2026-12-14'] },
          driver: { status: 'ACTIVE', licenseExpiresOn: '2026-12-14' },
        },
        [trip({ pickupAt: at('07:00') }), trip(wheelchair), trip(wheelchair)],
      ),
    ).toEqual([
      'license_expired',
      'vehicle_document_expired',
      'too_many_at_once',
      'trip_outside_hours',
    ]);
    expect(
      runWarnings({ ...run, vehicle: { ...vehicle, hasLift: false } }, [trip(wheelchair)]),
    ).toEqual(['needs_lift']);
    const lunch = { ...run, breaks: [{ startsAt: at('12:00'), endsAt: at('12:30') }] };
    const warningsAt = (time: string) => runWarnings(lunch, [trip({ pickupAt: at(time) })]);
    expect(warningsAt('11:59')).toEqual([]);
    expect(warningsAt('12:00')).toEqual(['trip_in_break']);
    expect(warningsAt('12:30')).toEqual([]);
    expect(runWarnings({ ...run, vehicle: null, driver: null }, [])).toEqual([
      'no_driver',
      'no_vehicle',
    ]);
  });
});

describe('authorization', () => {
  const planned = { serviceDate: '2026-12-15', memberId: 'm', payerId: 'p' };
  const payer = { requiresAuthorization: true };
  const authorization = {
    memberId: 'm',
    payerId: 'p',
    validFrom: '2026-12-01',
    validTo: '2026-12-15',
    tripsAuthorized: 2,
    tripsUsed: 1,
  };

  it.each([
    [null, authorization],
    ['authorization_missing', null],
    ['authorization_other_member', { ...authorization, memberId: 'x' }],
    ['authorization_other_payer', { ...authorization, payerId: 'x' }],
    ['authorization_not_valid', { ...authorization, validTo: '2026-12-14' }],
    ['authorization_used_up', { ...authorization, tripsUsed: 2 }],
    [null, { ...authorization, tripsAuthorized: null, tripsUsed: 900 }],
  ])('answers %s', (problem, given) => {
    expect(authorizationProblem(planned, payer, given)).toBe(problem);
  });

  it('is not needed for other payers', () => {
    expect(authorizationProblem(planned, { requiresAuthorization: false }, null)).toBeNull();
    expect(authorizationProblem({ ...planned, payerId: null }, null, null)).toBeNull();
  });
});

describe('corrected times', () => {
  const saved = { pickedUpAt: '2026-12-15T09:00', droppedOffAt: '2026-12-15T10:00' };
  const problems = (
    change: object,
    before: typeof saved | Record<keyof typeof saved, null> = saved,
  ) => realTimeProblems('2026-12-15', before, { ...saved, ...change }, '2026-12-16T12:00');

  it('accepts times near the day of the trip, also after midnight', () => {
    expect(problems({ pickedUpAt: '2026-12-15T09:10' })).toEqual({});
    expect(problems({ pickedUpAt: '2026-12-15T23:50', droppedOffAt: '2026-12-16T00:20' })).toEqual(
      {},
    );
    expect(problems({}, { pickedUpAt: null, droppedOffAt: null })).toEqual({});
  });

  it.each([
    [{ pickedUpAt: null }, { pickedUpAt: 'invalid_type' }],
    [{ pickedUpAt: '2026-12-13T09:00' }, { pickedUpAt: 'not_near_trip_day' }],
    [{ droppedOffAt: '2026-12-16T12:01' }, { droppedOffAt: 'future_time' }],
    [{ droppedOffAt: '2026-12-15T09:00' }, { droppedOffAt: 'dropoff_before_pickup' }],
    [{ pickedUpAt: '2026-12-15T11:00' }, { droppedOffAt: 'dropoff_before_pickup' }],
  ])('refuses %o', (change, expected) => {
    expect(problems(change)).toEqual(expected);
  });

  it('does not check times that stay the same', () => {
    const odd = { pickedUpAt: '2026-11-01T09:00', droppedOffAt: '2026-11-01T09:00' };
    expect(realTimeProblems('2026-12-15', odd, odd, '2026-12-16T12:00')).toEqual({});
  });
});
