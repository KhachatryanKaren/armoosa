import type { Prisma, Transaction } from '@armoosa/database';
import {
  authorizationProblem,
  AUTHORIZED_STATUSES,
  type AuthorizationProblem,
} from '@armoosa/domain';

type CoveredTrip = Prisma.TripGetPayload<{ include: { payer: true } }>;

const dayOf = (date: Date) => date.toISOString().slice(0, 10);

/**
 * Loads the authorizations of all these trips and gives back a check for one trip after the other.
 * Each trip that passes uses up one trip of its authorization for the next checks.
 * With `lock` two dispatchers cannot use up the last authorized trip at the same time.
 */
export async function authorizationCheck(
  tx: Transaction,
  companyId: string,
  trips: readonly CoveredTrip[],
  { lock }: { readonly lock: boolean },
): Promise<(trip: CoveredTrip) => AuthorizationProblem | null> {
  const ids = [...new Set(trips.map(({ authorizationId }) => authorizationId))].filter(
    (id) => id !== null,
  );
  if (ids.length === 0) {
    return (trip) => problemOf(trip, null);
  }
  if (lock) {
    await tx.$queryRaw`
      SELECT id FROM "authorization" WHERE id = ANY(${ids}::uuid[]) ORDER BY id FOR UPDATE`;
  }
  const authorizations = await tx.authorization.findMany({
    where: { companyId, id: { in: ids } },
  });
  const counts = await tx.trip.groupBy({
    by: ['authorizationId'],
    where: {
      companyId,
      authorizationId: { in: ids },
      id: { notIn: trips.map(({ id }) => id) },
      status: { in: [...AUTHORIZED_STATUSES] },
    },
    _count: true,
  });
  const used = new Map(counts.map(({ authorizationId, _count }) => [authorizationId, _count]));
  const byId = new Map(authorizations.map((one) => [one.id, one]));

  return (trip) => {
    const { authorizationId } = trip;
    const authorization = authorizationId === null ? undefined : byId.get(authorizationId);
    const tripsUsed = used.get(authorizationId) ?? 0;
    const problem = problemOf(
      trip,
      authorization === undefined ? null : { ...authorization, tripsUsed },
    );
    if (problem === null) {
      used.set(authorizationId, tripsUsed + 1);
    }
    return problem;
  };
}

function problemOf(
  trip: CoveredTrip,
  authorization: (Prisma.AuthorizationGetPayload<object> & { tripsUsed: number }) | null,
): AuthorizationProblem | null {
  return authorizationProblem(
    {
      serviceDate: dayOf(trip.serviceDate),
      memberId: trip.memberId,
      payerId: trip.payerId,
    },
    trip.payer,
    authorization && {
      memberId: authorization.memberId,
      payerId: authorization.payerId,
      validFrom: dayOf(authorization.validFrom),
      validTo: dayOf(authorization.validTo),
      tripsAuthorized: authorization.tripsAuthorized,
      tripsUsed: authorization.tripsUsed,
    },
  );
}
