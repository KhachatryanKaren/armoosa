import type { Transaction } from '@armoosa/database';
import { conflict } from './app-error.js';

/**
 * Refuses to change a trip that is on an issued invoice or on an insurance claim. Billing locks
 * the same charge, so both cannot happen at once.
 */
export async function refuseBilled(
  tx: Transaction,
  companyId: string,
  tripId: string,
): Promise<void> {
  await tx.$queryRaw`SELECT id FROM "trip_charge" WHERE "trip_id" = ${tripId}::uuid FOR UPDATE`;
  const charge = await tx.tripCharge.findFirst({
    where: {
      companyId,
      tripId,
      OR: [{ claimId: { not: null } }, { invoice: { status: { not: 'DRAFT' } } }],
    },
  });
  if (charge !== null) {
    throw charge.claimId === null
      ? conflict('trip_invoiced', 'The trip is on an issued invoice')
      : conflict('trip_claimed', 'The trip is on an insurance claim');
  }
}
