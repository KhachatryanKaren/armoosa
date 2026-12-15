import type { Transaction } from '@armoosa/database';
import { conflict } from '../common/app-error.js';

/**
 * Refuses to change a trip that is on an issued invoice. Issuing locks the same charge, so both
 * cannot happen at once.
 */
export async function refuseInvoiced(
  tx: Transaction,
  companyId: string,
  tripId: string,
): Promise<void> {
  await tx.$queryRaw`SELECT id FROM "trip_charge" WHERE "trip_id" = ${tripId}::uuid FOR UPDATE`;
  const invoiced = await tx.tripCharge.count({
    where: { companyId, tripId, invoice: { status: { not: 'DRAFT' } } },
  });
  if (invoiced > 0) {
    throw conflict('trip_invoiced', 'The trip is on an issued invoice');
  }
}
