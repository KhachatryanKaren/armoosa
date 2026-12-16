import type { Prisma } from '@armoosa/database';
import { isCancelled } from '@armoosa/domain';
import { createHash } from 'node:crypto';
import { notesOf, personName, vehicleName } from '../trips/trip-data.js';

type PlannedRun = Prisma.RunGetPayload<{ include: { vehicle: true } }>;
type PlannedTrip = Prisma.TripGetPayload<{
  include: { member: true; levelOfService: true; stops: true };
}>;

/**
 * Names one state of everything that the driver has to know about a run. It is the same for the
 * app and the board, so the office sees whether the driver has read this state. The steps of the
 * driver do not change it.
 */
export function planVersion(run: PlannedRun, trips: readonly PlannedTrip[]): string {
  const plan = [
    [run.startTime, run.endTime, run.vehicle && vehicleName(run.vehicle), run.notes],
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
