import type { VoidClaimsInput } from '@armoosa/contracts';
import { together, type Transaction } from '@armoosa/database';
import { missingForClaims, takesClaimChanges } from '@armoosa/domain';
import { Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import type { Member } from '../auth/access.js';
import { conflict } from '../common/app-error.js';
import { lockBatch, notAllowed } from './claim-answer.service.js';
import { ClaimSetupService } from './claim-setup.service.js';
import { ACTIVE_CORRECTION, findBatch, saveBatch } from './claim-store.js';

/**
 * Cancels claims at the payer. For every claim there is a new one with the same content, which
 * only says that the old one does not count any more. Its trips stay locked until it is sent.
 */
@Injectable()
export class ClaimVoidService {
  constructor(
    private readonly audit: AuditService,
    private readonly setups: ClaimSetupService,
  ) {}

  create(
    member: Member,
    batchId: string,
    { claimIds, reason }: VoidClaimsInput,
  ): Promise<{ id: string }> {
    const { companyId } = member;
    const ids = [...new Set(claimIds)];
    return member.run(async (tx) => {
      const { isSent, isVoid, claimType } = await lockBatch(tx, companyId, batchId);
      if (!isSent) {
        throw conflict('claim_not_sent', 'Only a sent file can have answers');
      }
      // New claims of the same trips wait, and then see the cancellation.
      await tx.$queryRaw`
        SELECT id FROM "trip_charge"
        WHERE "company_id" = ${companyId}::uuid
          AND ("claim_id" = ANY(${ids}::uuid[]) OR "corrects_claim_id" = ANY(${ids}::uuid[]))
        ORDER BY id FOR UPDATE`;
      const [{ row, file }, setup, { timezone }, claims] = await together(
        () => findBatch(tx, companyId, batchId),
        () => this.setups.load(tx, companyId),
        () => tx.companySettings.findUniqueOrThrow({ where: { companyId } }),
        () =>
          tx.claim.findMany({
            where: {
              companyId,
              batchId,
              id: { in: ids },
              OR: [{ cancelReason: null }, { isCorrected: true }],
              corrections: { none: ACTIVE_CORRECTION },
            },
            orderBy: { number: 'asc' },
          }),
      );
      if (isVoid || claims.length !== ids.length) {
        throw notAllowed();
      }
      if (!takesClaimChanges(claimType)) {
        throw conflict('claim_medicare', 'Medicare refuses every claim that is not an original');
      }
      if (claims.some(({ answer }) => answer === 'REFUSED')) {
        throw conflict('claim_refused', 'Payers do not cancel a claim that they have refused');
      }
      if (missingForClaims(setup).length > 0) {
        throw conflict('claim_setup_missing', 'The set-up for claims is not complete');
      }

      const contentOf = new Map(file.claims.map((claim) => [claim.number, claim]));
      const { id, number } = await saveBatch(tx, member, {
        payerId: row.payerId,
        isTest: false,
        isVoid: true,
        periodFrom: row.periodFrom,
        periodTo: row.periodTo,
        currency: row.currency,
        timezone,
        // The company must be the same as on the old claims, but the file goes out in the way of
        // today.
        sender: {
          ...setup,
          name: file.sender.name,
          npi: file.sender.npi,
          taxId: file.sender.taxId,
          taxonomy: file.sender.taxonomy,
          address: file.sender.address,
        },
        payer: file.payer,
        claims: claims.map((claim) => {
          const content = contentOf.get(claim.number);
          if (claim.payerNumber === null || content === undefined) {
            throw conflict('claim_no_payer_number', 'A cancellation needs the number of the payer');
          }
          return {
            memberId: claim.memberId,
            correctsId: claim.id,
            content: { ...content, replaces: claim.payerNumber },
          };
        }),
      });
      await tx.claim.updateMany({
        where: { companyId, id: { in: ids }, cancelReason: null },
        data: { cancelReason: reason },
      });
      await this.audit.recordMany(tx, member, [
        {
          action: 'CREATE',
          entityType: 'claim_batch',
          entityId: id,
          after: { number, payerId: row.payerId, isVoid: true, count: claims.length },
          reason,
        },
        ...claims.map((claim) => ({
          action: 'UPDATE' as const,
          entityType: 'claim',
          entityId: claim.id,
          before: { number: claim.number, isCancelled: claim.cancelReason !== null },
          after: { number: claim.number, isCancelled: true },
          reason,
        })),
      ]);
      return { id };
    });
  }

  /** The trips are free as soon as the cancellation is on its way. */
  async markSent(
    tx: Transaction,
    companyId: string,
    batchId: string,
    isSent: boolean,
  ): Promise<void> {
    const voids = await tx.claim.findMany({
      where: { companyId, batchId, cancelReason: null },
      select: { correctsId: true, batch: { select: { payerId: true } } },
    });
    const ids = voids.flatMap(({ correctsId }) => correctsId ?? []);
    if (!isSent) {
      const payerId = voids[0]?.batch.payerId ?? '';
      const billed = await tx.tripCharge.count({
        where: { companyId, payerId, correctsClaimId: { in: ids }, claimId: { not: null } },
      });
      if (billed > 0) {
        throw conflict('claim_trips_billed', 'The trips are already on a new claim');
      }
      return;
    }
    await tx.claim.updateMany({
      where: { companyId, id: { in: ids } },
      data: { isCorrected: true },
    });
    await tx.$executeRaw`
      UPDATE "trip_charge"
      SET "corrects_claim_id" = "claim_id", "claim_id" = NULL, "updated_at" = now()
      WHERE "company_id" = ${companyId}::uuid AND "claim_id" = ANY(${ids}::uuid[])`;
  }

  /** The payer never saw the cancellation, so the old claims count again. */
  async takeBack(tx: Transaction, companyId: string, ids: string[]): Promise<void> {
    await tx.claim.updateMany({
      where: { companyId, id: { in: ids }, isCorrected: false },
      data: { cancelReason: null },
    });
  }
}
