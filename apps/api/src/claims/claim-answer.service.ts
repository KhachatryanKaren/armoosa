import type { NewClaimAnswerInput } from '@armoosa/contracts';
import type { Transaction } from '@armoosa/database';
import {
  claimStanding,
  fromHundredths,
  toHundredths,
  toLocal,
  type ClaimAnswer,
  type ClaimAnswerKind,
} from '@armoosa/domain';
import { Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import type { Member } from '../auth/access.js';
import { conflict, invalid, notFound } from '../common/app-error.js';

const notAllowed = () =>
  conflict('claim_step_not_allowed', 'Somebody may have just changed these claims');

const dayOf = (date: Date) => date.toISOString().slice(0, 10);

const toAnswer = (row: {
  kind: string;
  amount: { toFixed(digits: number): string } | null;
  payerNumber: string | null;
}): ClaimAnswer => ({
  kind: row.kind as ClaimAnswerKind,
  amount: row.amount?.toFixed(2) ?? null,
  payerNumber: row.payerNumber,
});

/** Everybody who changes the claims of a file waits here, so nobody works with an old state. */
export async function lockBatch(
  tx: Transaction,
  companyId: string,
  id: string,
): Promise<{ isTest: boolean; isSent: boolean }> {
  await tx.$queryRaw`
    SELECT id FROM "claim_batch"
    WHERE id = ${id}::uuid AND "company_id" = ${companyId}::uuid FOR UPDATE`;
  const row = await tx.claimBatch.findFirst({
    where: { id, companyId },
    select: { isTest: true, sentAt: true },
  });
  if (row === null) {
    throw notFound();
  }
  return { isTest: row.isTest, isSent: !row.isTest && row.sentAt !== null };
}

/** What the payer says about claims, and the correction of a claim that the payer already has. */
@Injectable()
export class ClaimAnswerService {
  constructor(private readonly audit: AuditService) {}

  /** The same answer for one claim or for many. Without an amount, `PAID` means the whole rest. */
  add(member: Member, batchId: string, input: NewClaimAnswerInput): Promise<void> {
    const { companyId } = member;
    const { claimIds, kind, answeredOn, amount, ...rest } = input;
    return member.run(async (tx) => {
      await this.lockSent(tx, companyId, batchId);
      const { timezone } = await tx.companySettings.findUniqueOrThrow({ where: { companyId } });
      if (answeredOn > toLocal(new Date(), timezone).day) {
        throw invalid({ answeredOn: 'future_date' });
      }
      const ids = [...new Set(claimIds)];
      const claims = await this.load(tx, companyId, batchId, ids);
      if (claims.length !== ids.length) {
        throw notAllowed();
      }

      const added = claims.map((claim) => {
        const total = toHundredths(claim.total.toFixed(2));
        const left = total - toHundredths(claim.paid.toFixed(2));
        const paid = amount === null ? left : toHundredths(amount);
        if (kind === 'PAID' && paid <= 0n) {
          throw notAllowed();
        }
        const answer = {
          kind,
          amount: kind === 'PAID' ? fromHundredths(paid) : null,
          payerNumber: rest.payerNumber,
        };
        // An answer can be entered later than the next one.
        const position = claim.answers.findIndex((other) => dayOf(other.answeredOn) > answeredOn);
        const answers = claim.answers.map(toAnswer);
        answers.splice(position === -1 ? answers.length : position, 0, answer);
        const standing = claimStanding(answers);
        if (toHundredths(standing.paid) > total) {
          throw invalid({ amount: 'more_than_claim' });
        }
        return { claim, answer, standing };
      });
      const saved = await tx.claimAnswer.createManyAndReturn({
        data: added.map(({ claim, answer }) => ({
          ...rest,
          ...answer,
          companyId,
          claimId: claim.id,
          answeredOn: new Date(answeredOn),
          savedByName: member.actorName,
        })),
        select: { id: true, claimId: true },
      });
      // One statement for all claims, because every trip to the database takes time.
      await tx.$executeRaw`
        UPDATE "claim" SET "answer" = next.answer, "paid" = next.paid,
          "payer_number" = next.payer_number, "updated_at" = now()
        FROM unnest(
          ${added.map(({ claim }) => claim.id)}::uuid[],
          ${added.map(({ standing }) => standing.answer)}::text[],
          ${added.map(({ standing }) => standing.paid)}::numeric[],
          ${added.map(({ standing }) => standing.payerNumber)}::text[]
        ) AS next(id, answer, paid, payer_number)
        WHERE "claim".id = next.id AND "company_id" = ${companyId}::uuid`;

      const idOf = new Map(saved.map(({ id, claimId }) => [claimId, id]));
      await this.audit.recordMany(
        tx,
        member,
        added.map(({ claim, answer }) => ({
          action: 'CREATE',
          entityType: 'claim_answer',
          entityId: idOf.get(claim.id) ?? claim.id,
          after: { number: claim.number, answeredOn, ...rest, ...answer },
        })),
      );
    });
  }

  /** For a wrong entry. The claim goes back to what the other answers say. */
  cancel(member: Member, batchId: string, answerId: string, reason: string): Promise<void> {
    const { companyId } = member;
    return member.run(async (tx) => {
      await this.lockSent(tx, companyId, batchId);
      const answer = await tx.claimAnswer.findFirst({
        where: { id: answerId, companyId, claim: { batchId } },
      });
      if (answer === null) {
        throw notFound();
      }
      const [claim] = await this.load(tx, companyId, batchId, [answer.claimId]);
      if (claim === undefined || answer.cancelReason !== null) {
        throw notAllowed();
      }
      const others = claim.answers.filter(({ id }) => id !== answerId).map(toAnswer);
      const standing = claimStanding(others);
      if (toHundredths(standing.paid) > toHundredths(claim.total.toFixed(2))) {
        // It was a refusal between two payments that are too much together.
        throw conflict('claim_answer_needed', 'The payments would be more than the claim');
      }
      await tx.claimAnswer.update({
        where: { id: answerId, companyId },
        data: { cancelReason: reason },
      });
      await tx.claim.update({ where: { id: claim.id, companyId }, data: standing });
      await this.audit.record(tx, member, {
        action: 'UPDATE',
        entityType: 'claim_answer',
        entityId: answerId,
        before: { number: claim.number, ...toAnswer(answer), isCancelled: false },
        after: { isCancelled: true },
        reason,
      });
    });
  }

  /**
   * Frees the trips of a claim that the payer already has. The next claim of these trips replaces
   * it. A new claim for the same trips would be refused as a duplicate.
   */
  correct(member: Member, batchId: string, claimId: string, reason: string): Promise<void> {
    const { companyId } = member;
    return member.run(async (tx) => {
      await this.lockSent(tx, companyId, batchId);
      const [claim] = await this.load(tx, companyId, batchId, [claimId]);
      if (claim === undefined) {
        throw notAllowed();
      }
      if (claim.payerNumber === null) {
        throw conflict('claim_no_payer_number', 'A correction needs the number of the payer');
      }
      await tx.claim.update({
        where: { id: claimId, companyId },
        data: { cancelReason: reason, isCorrected: true },
      });
      await tx.tripCharge.updateMany({
        where: { companyId, claimId },
        data: { claimId: null, correctsClaimId: claimId },
      });
      await this.audit.record(tx, member, {
        action: 'UPDATE',
        entityType: 'claim',
        entityId: claimId,
        before: { number: claim.number, isCorrected: false },
        after: { number: claim.number, isCorrected: true },
        reason,
      });
    });
  }

  private async lockSent(tx: Transaction, companyId: string, batchId: string): Promise<void> {
    const { isSent } = await lockBatch(tx, companyId, batchId);
    if (!isSent) {
      throw conflict('claim_not_sent', 'Only a sent file can have answers');
    }
  }

  /** Claims that are not cancelled, with the answers that count, oldest first. */
  private load(tx: Transaction, companyId: string, batchId: string, ids: string[]) {
    return tx.claim.findMany({
      where: { companyId, batchId, id: { in: ids }, cancelReason: null },
      include: {
        answers: {
          where: { cancelReason: null },
          orderBy: [{ answeredOn: 'asc' }, { id: 'asc' }],
        },
      },
    });
  }
}
