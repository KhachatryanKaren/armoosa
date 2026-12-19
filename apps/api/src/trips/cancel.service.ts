import type { CancelledMany, CancelManyInput } from '@armoosa/contracts';
import type { Transaction } from '@armoosa/database';
import { cancelStatus, nextSteps, type TripStatus } from '@armoosa/domain';
import { Injectable } from '@nestjs/common';
import type { Member } from '../auth/access.js';

interface CancelledTrip {
  readonly id: string;
  readonly status: TripStatus;
  readonly pickupAt: Date | null;
}

/** Cancels trips that are locked already. Near its pickup a trip becomes a late cancel. */
export async function cancelTrips(
  tx: Transaction,
  { companyId, userId, actorName }: Member,
  trips: readonly CancelledTrip[],
  note: string | null,
): Promise<void> {
  const { lateCancelHours } = await tx.companySettings.findUniqueOrThrow({ where: { companyId } });
  const now = new Date();
  const changes = trips.map((trip) => ({
    ...trip,
    to: cancelStatus(trip.pickupAt, lateCancelHours, now),
  }));
  for (const status of ['CANCELLED', 'LATE_CANCEL'] as const) {
    const ids = changes.filter(({ to }) => to === status).map(({ id }) => id);
    if (ids.length > 0) {
      await tx.trip.updateMany({ where: { companyId, id: { in: ids } }, data: { status } });
    }
  }
  await tx.tripEvent.createMany({
    data: changes.map(({ id, status, to }) => ({
      companyId,
      tripId: id,
      fromStatus: status,
      toStatus: to,
      actorId: userId,
      actorName,
      note,
    })),
  });
}

/** Cancels the trips that a person has chosen in the list. */
@Injectable()
export class CancelService {
  /** Cancels all trips that are allowed, and says why the others are not. */
  cancel(member: Member, { items, note }: CancelManyInput): Promise<CancelledMany> {
    const ids = items.map(({ tripId }) => tripId);
    return member.run(async (tx) => {
      // Always in the same order, so two dispatchers never wait for each other.
      await tx.$queryRaw`SELECT id FROM "trip" WHERE id = ANY(${ids}::uuid[]) ORDER BY id FOR UPDATE`;
      const trips = await tx.trip.findMany({
        where: { companyId: member.companyId, id: { in: ids } },
        select: { id: true, status: true, pickupAt: true },
      });
      const problemOf = ({ tripId, from }: (typeof items)[number]) => {
        const status = trips.find(({ id }) => id === tripId)?.status;
        if (status !== from) return 'changed_meanwhile';
        return nextSteps(status).includes('CANCELLED') ? null : 'step_not_allowed';
      };
      const refused = items.flatMap((item) => {
        const problem = problemOf(item);
        return problem === null ? [] : [{ tripId: item.tripId, problem }];
      });
      const good = trips.filter(({ id }) => refused.every(({ tripId }) => tripId !== id));
      await cancelTrips(tx, member, good, note);
      return { cancelled: good.length, refused };
    });
  }
}
