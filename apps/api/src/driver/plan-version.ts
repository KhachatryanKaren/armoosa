import type { Prisma, Transaction } from '@armoosa/database';
import { isCancelled } from '@armoosa/domain';
import { createHash } from 'node:crypto';
import { notesOf, personName, vehicleName } from '../trips/trip-data.js';

type PlannedRun = Prisma.RunGetPayload<{ include: { vehicle: true; garage: true } }>;
type PlannedTrip = Prisma.TripGetPayload<{
  include: { member: true; levelOfService: true; stops: true };
}>;
type Reading = Prisma.RunReadingGetPayload<object>;

/**
 * Names one state of everything that the driver has to know about a run. It is the same for the
 * app and the board, so the office sees whether the driver has read this state. The steps of the
 * driver do not change it.
 */
export function planVersion(run: PlannedRun, trips: readonly PlannedTrip[]): string {
  const plan = [
    [run.startTime, run.endTime, run.vehicle && vehicleName(run.vehicle), run.notes],
    // Runs without them keep the version that their drivers have already read.
    ...(run.breaks.length > 0 || run.garage !== null ? [[run.breaks, run.garage?.name]] : []),
    ...trips
      .filter(({ status }) => !isCancelled(status))
      .sort((one, other) => (one.id < other.id ? -1 : 1))
      .map((trip) => [
        trip.id,
        personName(trip.member),
        trip.member.mobile ?? trip.member.phone,
        trip.member.alert,
        trip.pickupAt,
        trip.pickupUntil,
        trip.appointmentAt,
        [trip.pickupLabel, trip.pickupAddress],
        trip.stops.map(({ label, address }) => [label, address]),
        [trip.dropoffLabel, trip.dropoffAddress],
        trip.levelOfService.name,
        trip.escorts,
        trip.careAttendants,
        notesOf(trip),
      ]),
  ];
  return createHash('sha256').update(JSON.stringify(plan)).digest('base64url');
}

/** When the plan was changed last, or a little later: the steps of the driver count too. */
export function planChangedAt(
  run: PlannedRun,
  trips: readonly PlannedTrip[],
  { tripLeftAt }: Reading,
): Date {
  const rows = [run, run.vehicle, run.garage, ...trips.flatMap((trip) => [trip, trip.member])];
  const times = [tripLeftAt, ...rows.map((row) => row?.updatedAt)];
  return new Date(Math.max(...times.map((time) => time?.getTime() ?? 0)));
}

/** To be called when trips were taken off a run, because nothing else of the run shows it. */
export async function tripsLeft(tx: Transaction, companyId: string, runId: string): Promise<void> {
  await tx.runReading.updateMany({
    where: { companyId, runId },
    data: { tripLeftAt: new Date() },
  });
}

interface RunOfDriver {
  readonly status: string;
  readonly serviceDate: Date;
  readonly driverId: string | null;
  readonly shifts: readonly { readonly driverId: string }[];
}

/**
 * Whether the driver has to know the plan now. The plan of the next days is not finished yet,
 * and a night shift goes on after midnight. `shifts` are only the open ones.
 */
export const hasToBeRead = (
  { status, serviceDate, driverId, shifts }: RunOfDriver,
  today: string,
): boolean =>
  (status === 'PLANNED' || status === 'ACTIVE') &&
  (serviceDate.toISOString().startsWith(today) ||
    shifts.some((shift) => shift.driverId === driverId));
