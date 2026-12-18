import { addMinutes } from './time.js';

const DAY_MS = 24 * 60 * 60 * 1000;

export const TRIP_STATUSES = [
  'WILL_CALL',
  'SCHEDULED',
  'ASSIGNED',
  'EN_ROUTE',
  'ARRIVED',
  'ON_BOARD',
  'COMPLETED',
  'NO_SHOW',
  'CANCELLED',
  'LATE_CANCEL',
] as const;
export type TripStatus = (typeof TRIP_STATUSES)[number];

/** Steps that a person can choose. Assigning and late cancelling are decided by the system. */
const NEXT_STEPS: Readonly<Record<TripStatus, readonly TripStatus[]>> = {
  WILL_CALL: ['SCHEDULED', 'CANCELLED'],
  SCHEDULED: ['CANCELLED'],
  ASSIGNED: ['EN_ROUTE', 'CANCELLED'],
  EN_ROUTE: ['ARRIVED', 'ASSIGNED', 'CANCELLED'],
  ARRIVED: ['ON_BOARD', 'NO_SHOW', 'CANCELLED'],
  ON_BOARD: ['COMPLETED'],
  COMPLETED: [],
  NO_SHOW: [],
  CANCELLED: [],
  LATE_CANCEL: [],
};

export const nextSteps = (status: TripStatus): readonly TripStatus[] => NEXT_STEPS[status];

/** The plan can be changed only before the driver leaves. */
export const canEditTrip = (status: TripStatus): boolean =>
  PLANNED_STATUSES.some((planned) => planned === status);

export const canAssignTrip = (status: TripStatus): boolean =>
  status === 'SCHEDULED' || status === 'ASSIGNED';

export const isFinished = (status: TripStatus): boolean => NEXT_STEPS[status].length === 0;

export const FINISHED_STATUSES = ['COMPLETED', 'NO_SHOW', 'CANCELLED', 'LATE_CANCEL'] as const;
export type FinishedStatus = (typeof FINISHED_STATUSES)[number];

/** What a finished trip can be corrected to. Other trips go on with their usual steps. */
export const correctedStatuses = (status: TripStatus): readonly FinishedStatus[] =>
  isFinished(status) ? FINISHED_STATUSES.filter((other) => other !== status) : [];

/** Whether the trip really took place, so it has a driver and a vehicle. */
export const keepsCrew = (status: TripStatus): boolean =>
  status === 'COMPLETED' || status === 'NO_SHOW';

/** Real times of a trip on the clock of the company, as `YYYY-MM-DDTHH:mm`. */
export interface RealTimes {
  readonly pickedUpAt: string | null;
  readonly droppedOffAt: string | null;
}

export type RealTimeProblem =
  'invalid_type' | 'not_near_trip_day' | 'future_time' | 'dropoff_before_pickup';

/**
 * Checks corrected times of a completed trip. Times that stay the same are not checked again.
 * One day before and after is allowed, because a night trip can pass midnight.
 */
export function realTimeProblems(
  serviceDate: string,
  saved: RealTimes,
  corrected: RealTimes,
  now: string,
): Partial<Record<keyof RealTimes, RealTimeProblem>> {
  const problemOf = (name: keyof RealTimes): RealTimeProblem | undefined => {
    const time = corrected[name];
    if (time === saved[name]) return undefined;
    // A time that is known cannot become unknown.
    if (time === null) return 'invalid_type';
    const away = Math.abs(Date.parse(time.slice(0, 10)) - Date.parse(serviceDate));
    if (away > DAY_MS) return 'not_near_trip_day';
    return time > now ? 'future_time' : undefined;
  };
  const { pickedUpAt, droppedOffAt } = corrected;
  const changed = pickedUpAt !== saved.pickedUpAt || droppedOffAt !== saved.droppedOffAt;
  const wrongOrder =
    changed && pickedUpAt !== null && droppedOffAt !== null && droppedOffAt <= pickedUpAt;
  const pickup = problemOf('pickedUpAt');
  const dropoff = problemOf('droppedOffAt') ?? (wrongOrder ? 'dropoff_before_pickup' : undefined);
  return {
    ...(pickup !== undefined && { pickedUpAt: pickup }),
    ...(dropoff !== undefined && { droppedOffAt: dropoff }),
  };
}

/** Not started and not finished, so it can still be cancelled together with others. */
export const PLANNED_STATUSES = ['WILL_CALL', 'SCHEDULED', 'ASSIGNED'] as const;

/** Trips with these statuses use up an authorization. A planned trip without a run does not yet. */
export const AUTHORIZED_STATUSES = [
  'ASSIGNED',
  'EN_ROUTE',
  'ARRIVED',
  'ON_BOARD',
  'COMPLETED',
] as const;

export const isCancelled = (status: TripStatus): boolean =>
  status === 'CANCELLED' || status === 'LATE_CANCEL';

/** A will-call has no pickup time yet, so cancelling it is never late. */
export function cancelStatus(
  pickupAt: Date | null,
  lateCancelHours: number,
  now: Date,
): 'CANCELLED' | 'LATE_CANCEL' {
  return pickupAt !== null && addMinutes(pickupAt, -lateCancelHours * 60) < now
    ? 'LATE_CANCEL'
    : 'CANCELLED';
}

/** The passenger is still waiting, and the window with the allowed delay is over. */
export function isLate(
  trip: { readonly status: TripStatus; readonly pickupUntil: Date | null },
  toleranceMinutes: number,
  now: Date,
): boolean {
  return (
    ['SCHEDULED', 'ASSIGNED', 'EN_ROUTE'].includes(trip.status) &&
    trip.pickupUntil !== null &&
    addMinutes(trip.pickupUntil, toleranceMinutes) < now
  );
}

/** Whole minutes after the planned time. Within the allowed delay nothing is late. */
export function minutesLate(planned: Date, real: Date, toleranceMinutes: number): number {
  return addMinutes(planned, toleranceMinutes) < real
    ? Math.ceil((real.getTime() - planned.getTime()) / 60_000)
    : 0;
}

export type PositionType = 'AMBULATORY' | 'WHEELCHAIR' | 'STRETCHER';

interface Load {
  readonly positionType: PositionType;
  readonly capacityUnits: number;
  readonly requiresLift: boolean;
  readonly escorts: number;
  readonly careAttendants: number;
}

/** A trip as the capacity check needs it. */
export interface PlannedTrip extends Load {
  readonly pickupAt: Date;
  readonly appointmentAt: Date | null;
  /** Time spent at stops on the way. */
  readonly stopMinutes: number;
}

export interface VehicleFacts {
  readonly status: string;
  readonly ambulatorySeats: number;
  readonly wheelchairPositions: number;
  readonly stretcherPositions: number;
  readonly hasLift: boolean;
  /** Ends of insurance, registration and inspection, as `YYYY-MM-DD`. */
  readonly documentDates: readonly (string | null)[];
}

export interface RunFacts {
  readonly serviceDate: string;
  readonly status: string;
  readonly attendants: number;
  readonly startsAt: Date;
  readonly endsAt: Date;
  readonly breaks: readonly { readonly startsAt: Date; readonly endsAt: Date }[];
  readonly vehicle: VehicleFacts | null;
  readonly driver: {
    readonly status: string;
    readonly licenseExpiresOn: string | null;
  } | null;
}

/** Until a maps provider gives real driving times. */
const ASSUMED_RIDE_MINUTES = 60;

/** The appointment, or an assumed end. */
export const rideEnd = ({ pickupAt, appointmentAt, stopMinutes }: PlannedTrip): Date =>
  appointmentAt !== null && appointmentAt > pickupAt
    ? appointmentAt
    : addMinutes(pickupAt, ASSUMED_RIDE_MINUTES + stopMinutes);

/** Escorts and attendants use normal seats, whatever the passenger uses. */
function fits(loads: readonly Load[], vehicle: VehicleFacts, attendants: number): boolean {
  const used = { AMBULATORY: attendants, WHEELCHAIR: 0, STRETCHER: 0 };
  for (const load of loads) {
    used[load.positionType] += load.capacityUnits;
    used.AMBULATORY += load.escorts + load.careAttendants;
  }
  return (
    used.AMBULATORY <= vehicle.ambulatorySeats &&
    used.WHEELCHAIR <= vehicle.wheelchairPositions &&
    used.STRETCHER <= vehicle.stretcherPositions
  );
}

/** Whether all these trips fit into the vehicle at every moment. */
export function tripsFit(
  trips: readonly PlannedTrip[],
  vehicle: VehicleFacts,
  attendants: number,
): boolean {
  // The number of people only grows at a pickup, so checking each pickup is enough.
  return trips.every(({ pickupAt }) =>
    fits(
      trips.filter((trip) => trip.pickupAt <= pickupAt && rideEnd(trip) > pickupAt),
      vehicle,
      attendants,
    ),
  );
}

export type AssignmentBlocker =
  | 'other_day'
  | 'run_closed'
  | 'vehicle_not_active'
  | 'driver_not_active'
  | 'needs_lift'
  | 'does_not_fit';

/** Reasons why this trip cannot be on this run at all. */
export function assignmentBlockers(
  trip: PlannedTrip & { readonly serviceDate: string },
  run: RunFacts,
): AssignmentBlocker[] {
  const { vehicle, driver } = run;
  const blockers: AssignmentBlocker[] = [];
  if (trip.serviceDate !== run.serviceDate) blockers.push('other_day');
  if (run.status !== 'PLANNED' && run.status !== 'ACTIVE') blockers.push('run_closed');
  if (driver !== null && driver.status !== 'ACTIVE') blockers.push('driver_not_active');
  if (vehicle !== null) {
    if (vehicle.status !== 'ACTIVE') blockers.push('vehicle_not_active');
    if (trip.requiresLift && !vehicle.hasLift) blockers.push('needs_lift');
    if (!fits([trip], vehicle, run.attendants)) blockers.push('does_not_fit');
  }
  return blockers;
}

export type RunWarning =
  | 'no_driver'
  | 'no_vehicle'
  | 'driver_not_active'
  | 'vehicle_not_active'
  | 'license_expired'
  | 'vehicle_document_expired'
  | 'needs_lift'
  | 'too_many_at_once'
  | 'trip_outside_hours'
  | 'trip_in_break';

/** Things a dispatcher should see on a run. They do not stop the work. */
export function runWarnings(run: RunFacts, trips: readonly PlannedTrip[]): RunWarning[] {
  const { driver, vehicle, serviceDate } = run;
  const over = (date: string | null) => date !== null && date < serviceDate;
  const warnings: RunWarning[] = [];

  if (driver === null) {
    warnings.push('no_driver');
  } else {
    if (driver.status !== 'ACTIVE') warnings.push('driver_not_active');
    if (over(driver.licenseExpiresOn)) warnings.push('license_expired');
  }
  if (vehicle === null) {
    warnings.push('no_vehicle');
  } else {
    if (vehicle.status !== 'ACTIVE') warnings.push('vehicle_not_active');
    if (vehicle.documentDates.some(over)) warnings.push('vehicle_document_expired');
    // The vehicle can be changed after the trips were assigned.
    if (!vehicle.hasLift && trips.some((trip) => trip.requiresLift)) warnings.push('needs_lift');
    // Based on assumed ride times, so it is a warning and not a blocker.
    if (!tripsFit(trips, vehicle, run.attendants)) warnings.push('too_many_at_once');
  }
  if (trips.some(({ pickupAt }) => pickupAt < run.startsAt || pickupAt > run.endsAt)) {
    warnings.push('trip_outside_hours');
  }
  const isInBreak = ({ pickupAt }: PlannedTrip) =>
    run.breaks.some(({ startsAt, endsAt }) => pickupAt >= startsAt && pickupAt < endsAt);
  if (trips.some(isInBreak)) {
    warnings.push('trip_in_break');
  }
  return warnings;
}

export type AuthorizationProblem =
  | 'authorization_missing'
  | 'authorization_other_member'
  | 'authorization_other_payer'
  | 'authorization_not_valid'
  | 'authorization_used_up';

/** Checks the permission of the payer. `null` means the trip may be assigned. */
export function authorizationProblem(
  trip: {
    readonly serviceDate: string;
    readonly memberId: string;
    readonly payerId: string | null;
  },
  payer: { readonly requiresAuthorization: boolean } | null,
  authorization: {
    readonly memberId: string;
    readonly payerId: string;
    readonly validFrom: string;
    readonly validTo: string;
    readonly tripsAuthorized: number | null;
    /** Other trips that use it and were not cancelled. */
    readonly tripsUsed: number;
  } | null,
): AuthorizationProblem | null {
  if (authorization === null) {
    return payer?.requiresAuthorization === true ? 'authorization_missing' : null;
  }
  if (authorization.memberId !== trip.memberId) return 'authorization_other_member';
  if (authorization.payerId !== trip.payerId) return 'authorization_other_payer';
  if (trip.serviceDate < authorization.validFrom || trip.serviceDate > authorization.validTo) {
    return 'authorization_not_valid';
  }
  return authorization.tripsAuthorized !== null &&
    authorization.tripsUsed >= authorization.tripsAuthorized
    ? 'authorization_used_up'
    : null;
}
