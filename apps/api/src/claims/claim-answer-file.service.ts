import {
  MAX_ANSWER_FILE_CLAIMS,
  type AnswerFileInput,
  type AnswerFileResult,
} from '@armoosa/contracts';
import { together, type Transaction } from '@armoosa/database';
import {
  matchRemittances,
  read835,
  RemittanceError,
  toLocal,
  type ClaimAnswerKind,
  type Remittance,
} from '@armoosa/domain';
import { Injectable } from '@nestjs/common';
import type { Member } from '../auth/access.js';
import { invalid } from '../common/app-error.js';
import { ClaimAnswerService } from './claim-answer.service.js';
import { CANCELLATION } from './claim-store.js';

function read(content: string): Remittance[] {
  let payments: Remittance[];
  try {
    payments = read835(content);
  } catch (error) {
    if (error instanceof RemittanceError) {
      throw invalid({ content: error.problem });
    }
    throw error;
  }
  const count = payments.reduce((sum, { claims }) => sum + claims.length, 0);
  if (count > MAX_ANSWER_FILE_CLAIMS) {
    throw invalid({ content: 'too_many_claims' });
  }
  return payments;
}

/** Enters the answers from the file 835 of a payer. The file itself is not kept. */
@Injectable()
export class ClaimAnswerFileService {
  constructor(private readonly answers: ClaimAnswerService) {}

  async read(member: Member, { content, save }: AnswerFileInput): Promise<AnswerFileResult> {
    const { companyId } = member;
    const payments = read(content);
    const numbers = [
      ...new Set(payments.flatMap(({ claims }) => claims.map(({ number }) => number))),
    ];
    return member.run(async (tx) => {
      if (save) {
        // Everybody who changes these claims waits. The order is always the same, so two files
        // never wait for each other.
        await tx.$queryRaw`
          SELECT id FROM "claim_batch"
          WHERE "company_id" = ${companyId}::uuid AND id IN (
            SELECT "batch_id" FROM "claim"
            WHERE "company_id" = ${companyId}::uuid AND (
              "number" = ANY(${numbers}::text[]) OR "corrects_id" IN (
                SELECT id FROM "claim"
                WHERE "company_id" = ${companyId}::uuid AND "number" = ANY(${numbers}::text[])
              )
            )
          )
          ORDER BY id FOR UPDATE`;
      }
      const [claims, setup, { timezone }] = await together(
        () => this.load(tx, companyId, numbers),
        () =>
          tx.claimSetup.findUnique({
            where: { companyId },
            select: { npi: true, taxId: true },
          }),
        () => tx.companySettings.findUniqueOrThrow({ where: { companyId } }),
      );
      const { payments: matched, changes } = matchRemittances(
        payments,
        claims,
        setup ?? { npi: null, taxId: null },
        toLocal(new Date(), timezone).day,
      );

      const claimOf = new Map(claims.map((claim) => [claim.number, claim]));
      const changed = [...changes].flatMap(([number, change]) => {
        const claim = claimOf.get(number);
        return claim === undefined ? [] : [{ claim, ...change }];
      });
      if (save && changed.length > 0) {
        await this.answers.save(tx, member, changed);
      }
      return {
        saved: save ? changed.reduce((sum, { answers }) => sum + answers.length, 0) : 0,
        payments: matched.map(({ payment, isOurs, lines }) => ({
          payerName: payment.payerName,
          payeeName: payment.payeeName,
          isOurs,
          reference: payment.reference,
          method: payment.method,
          paidOn: payment.paidOn,
          amount: payment.amount,
          adjustments: [...payment.adjustments],
          isBalanced: payment.isBalanced,
          hasAllRows: payment.hasAllRows,
          lines: lines.map(({ claim, state, kind, note }) => ({
            state,
            number: claim.number,
            batchId: isOurs ? (claimOf.get(claim.number)?.batchId ?? null) : null,
            patient: claim.patient,
            kind,
            charged: claim.charged,
            paid: claim.paid,
            note,
          })),
        })),
      };
    });
  }

  private async load(tx: Transaction, companyId: string, numbers: string[]) {
    const rows = await tx.claim.findMany({
      where: {
        companyId,
        OR: [
          { number: { in: numbers } },
          // The payer answers a cancellation with the number of the old claim.
          { ...CANCELLATION, corrects: { number: { in: numbers } } },
        ],
      },
      include: {
        batch: { select: { isTest: true, isVoid: true, sentAt: true } },
        corrections: { where: CANCELLATION, select: { number: true } },
        answers: {
          where: { cancelReason: null },
          orderBy: [{ answeredOn: 'asc' }, { id: 'asc' }],
        },
      },
    });
    return rows.map(
      ({ id, number, batchId, total, cancelReason, batch, answers, corrections }) => ({
        id,
        number,
        batchId,
        total: total.toFixed(2),
        state:
          batch.isTest || batch.sentAt === null
            ? ('NOT_SENT' as const)
            : cancelReason === null
              ? ('OPEN' as const)
              : ('CANCELLED' as const),
        isVoid: batch.isVoid,
        voidedBy: corrections[0]?.number ?? null,
        answers: answers.map(({ kind, amount, payerNumber, reference, answeredOn }) => ({
          kind: kind as ClaimAnswerKind,
          amount: amount?.toFixed(2) ?? null,
          payerNumber,
          reference,
          answeredOn: answeredOn.toISOString().slice(0, 10),
        })),
      }),
    );
  }
}
