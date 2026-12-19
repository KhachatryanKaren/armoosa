import type { Prisma, Transaction } from '@armoosa/database';
import type { Member } from '../auth/access.js';

/** Its number is given when it is saved. */
export type NewTrip = Prisma.TripCreateManyInput & { id: string };

/** Saves many planned trips with the first entry of their history. */
export async function saveNewTrips(
  tx: Transaction,
  { companyId, userId, actorName }: Member,
  trips: readonly NewTrip[],
): Promise<void> {
  if (trips.length === 0) {
    return;
  }
  // All numbers are taken at once, so trips added by hand meanwhile get the next ones.
  const { lastNumber } = await tx.tripCounter.upsert({
    where: { companyId },
    create: { companyId, lastNumber: trips.length },
    update: { lastNumber: { increment: trips.length } },
  });
  const first = lastNumber - trips.length + 1;
  const numbered = trips.map((trip, index) => ({ ...trip, number: first + index }));
  // A way back points at its way there, and many trips are saved in several steps.
  const isBack = ({ outboundTripId }: NewTrip) => Number(outboundTripId != null);
  await tx.trip.createMany({ data: numbered.sort((a, b) => isBack(a) - isBack(b)) });
  await tx.tripEvent.createMany({
    data: trips.map(({ id, status }) => ({
      companyId,
      tripId: id,
      toStatus: status,
      actorId: userId,
      actorName,
    })),
  });
}
