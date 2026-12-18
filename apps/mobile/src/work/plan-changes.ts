import type { DriverRun, DriverTrip, DriverWork } from '@armoosa/contracts';
import { isCancelled, isOpenForDriver } from '@armoosa/domain';

const RUN_FIELDS = {
  time: ({ startTime, endTime }) => [startTime, endTime],
  breaks: ({ breaks }) => breaks,
  garage: ({ garageName }) => garageName,
  vehicle: ({ vehicleName }) => vehicleName,
  notes: ({ notes }) => notes,
} as const satisfies Record<string, (run: DriverRun) => unknown>;
export type RunField = keyof typeof RUN_FIELDS;

const TRIP_FIELDS = {
  passenger: ({ passengerName }) => passengerName,
  time: ({ pickupAt, pickupUntil }) => [pickupAt, pickupUntil],
  pickup: ({ pickup }) => [pickup.label, pickup.address],
  stops: ({ stops }) => stops.map(({ label, address }) => [label, address]),
  appointment: ({ appointmentAt }) => appointmentAt,
  dropoff: ({ dropoff }) => [dropoff.label, dropoff.address],
  service: ({ levelOfService, escorts, careAttendants }) => [
    levelOfService,
    escorts,
    careAttendants,
  ],
  notes: ({ notes, passengerAlert }) => [notes, passengerAlert],
  phone: ({ passengerPhone }) => passengerPhone,
} as const satisfies Record<string, (trip: DriverTrip) => unknown>;
export type TripField = keyof typeof TRIP_FIELDS;

/** Something that the office changed and the driver has not confirmed yet. */
export type PlanChange =
  | { readonly kind: 'run-added' | 'run-removed'; readonly run: DriverRun }
  | { readonly kind: 'run-changed'; readonly run: DriverRun; readonly fields: readonly RunField[] }
  | {
      readonly kind: 'trip-added' | 'trip-removed' | 'trip-cancelled';
      readonly trip: DriverTrip;
    }
  | {
      readonly kind: 'trip-changed';
      readonly trip: DriverTrip;
      readonly before: DriverTrip;
      readonly fields: readonly TripField[];
    };

function changedFields<T, Field extends string>(
  fields: Readonly<Record<Field, (value: T) => unknown>>,
  before: T,
  after: T,
): Field[] {
  return (Object.keys(fields) as Field[]).filter(
    (field) => JSON.stringify(fields[field](before)) !== JSON.stringify(fields[field](after)),
  );
}

const isOpenShift = ({ shift }: DriverRun) => shift !== null && shift.endedAt === null;
/** The runs that the driver works on now. */
export const runsOfToday = ({ runs, today }: DriverWork): DriverRun[] =>
  runs.filter((run) => run.serviceDate === today || isOpenShift(run));
const tripsOf = (runs: readonly DriverRun[]) =>
  new Map(runs.flatMap(({ trips }) => trips).map((trip) => [trip.id, trip]));

/**
 * What the office changed for today, and in a night shift that is still open. The plan of the
 * next days is not finished yet, so its changes would only teach the driver to ignore the notice.
 * The steps of the driver and finished trips are not changes of the plan.
 */
export function planChanges(seen: DriverWork, now: DriverWork): PlanChange[] {
  const changes: PlanChange[] = [];
  const runs = runsOfToday(now);
  const trips = tripsOf(runs);
  const seenRuns = new Map(seen.runs.map((run) => [run.id, run]));
  // A trip that moves between today and another day is new today, or gone.
  const seenTrips = tripsOf(
    seen.runs.filter(
      ({ id, serviceDate }) => serviceDate === now.today || runs.some((run) => run.id === id),
    ),
  );

  for (const run of seen.runs) {
    const isGone = !now.runs.some(({ id }) => id === run.id);
    if (isGone && run.serviceDate === now.today && run.shift?.endedAt == null) {
      changes.push({ kind: 'run-removed', run });
    }
  }
  for (const run of runs) {
    const before = seenRuns.get(run.id);
    if (before === undefined) {
      changes.push({ kind: 'run-added', run });
    } else if (run.shift?.endedAt == null) {
      const fields = changedFields(RUN_FIELDS, before, run);
      if (fields.length > 0) {
        changes.push({ kind: 'run-changed', run, fields });
      }
    }
    for (const trip of run.trips) {
      const known = seenTrips.get(trip.id);
      if (known === undefined) {
        // The notice about a new run stands for all its trips.
        if (before !== undefined && isOpenForDriver(trip.status)) {
          changes.push({ kind: 'trip-added', trip });
        }
      } else if (isCancelled(trip.status) && isOpenForDriver(known.status)) {
        changes.push({ kind: 'trip-cancelled', trip });
      } else if (isOpenForDriver(trip.status)) {
        const fields = changedFields(TRIP_FIELDS, known, trip);
        if (fields.length > 0) {
          changes.push({ kind: 'trip-changed', trip, before: known, fields });
        }
      }
    }
    for (const trip of before?.trips ?? []) {
      if (!trips.has(trip.id) && isOpenForDriver(trip.status)) {
        changes.push({ kind: 'trip-removed', trip });
      }
    }
  }
  return changes;
}
