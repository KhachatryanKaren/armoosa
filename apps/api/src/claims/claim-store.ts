import { claimFileSchema } from '@armoosa/contracts';
import type { Prisma, Transaction } from '@armoosa/database';
import { toLocalText, type ClaimContent, type ClaimFile } from '@armoosa/domain';
import type { Member } from '../auth/access.js';
import { notFound } from '../common/app-error.js';
import { decrypt, encrypt } from '../common/encryption.js';

const contentPlace = (companyId: string) => `${companyId}:claim_batch:content`;

/** Claims that ask the payer to cancel another one, sent or not. */
export const CANCELLATION = { cancelReason: null, batch: { isVoid: true } } as const;

/**
 * Claims that replace or cancel another one at the payer. They still do after they are corrected
 * or cancelled at the payer themselves, but not when they were only cancelled here.
 */
export const ACTIVE_CORRECTION = {
  batch: { isTest: false },
  OR: [{ cancelReason: null }, { isCorrected: true }, { corrections: { some: CANCELLATION } }],
} satisfies Prisma.ClaimWhereInput;

/** The content is large and secret, so a list never reads it. */
export const BATCH_QUERY = {
  omit: { content: true },
  include: { payer: true },
} as const satisfies Prisma.ClaimBatchDefaultArgs;
export type BatchRow = Prisma.ClaimBatchGetPayload<typeof BATCH_QUERY>;

export async function findBatch(
  tx: Transaction,
  companyId: string,
  id: string,
): Promise<{ row: BatchRow; file: ClaimFile }> {
  const row = await tx.claimBatch.findFirst({
    where: { id, companyId },
    include: BATCH_QUERY.include,
  });
  if (row === null) {
    throw notFound();
  }
  const content = JSON.parse(decrypt(row.content, contentPlace(companyId))) as unknown;
  return { row, file: claimFileSchema.parse(content) };
}

interface NewBatch {
  readonly payerId: string;
  readonly isTest: boolean;
  readonly isVoid: boolean;
  readonly periodFrom: Date;
  readonly periodTo: Date;
  readonly currency: string;
  readonly timezone: string;
  /** Checked by `claimFileSchema`, which also takes out what does not belong to the file. */
  readonly sender: object;
  readonly payer: object;
  readonly claims: readonly {
    readonly memberId: string;
    /** The claim that this one replaces or cancels. */
    readonly correctsId: string | null;
    readonly content: ClaimContent;
  }[];
}

/** Gives the next numbers to a file and its claims, and saves them. */
export async function saveBatch(
  tx: Transaction,
  member: Member,
  { sender, payer, claims, timezone, ...batch }: NewBatch,
): Promise<{ id: string; number: number; claimIds: string[] }> {
  const { companyId } = member;
  const { lastBatchNumber: number, lastClaimNumber } = await tx.claimSetup.update({
    where: { companyId },
    data: {
      lastBatchNumber: { increment: 1 },
      lastClaimNumber: { increment: claims.length },
    },
  });
  const firstNumber = lastClaimNumber - claims.length + 1;
  const numbers = claims.map((_claim, index) => `C${String(firstNumber + index).padStart(6, '0')}`);
  const file = claimFileSchema.parse({
    number,
    createdAt: toLocalText(new Date(), timezone),
    isTest: batch.isTest,
    sender,
    payer,
    claims: claims.map(({ content }, index) => ({
      ...content,
      number: numbers[index],
      isVoid: batch.isVoid,
    })),
  });
  const { id } = await tx.claimBatch.create({
    data: {
      ...batch,
      companyId,
      number,
      content: encrypt(JSON.stringify(file), contentPlace(companyId)),
      savedByName: member.actorName,
    },
  });
  const saved = await tx.claim.createManyAndReturn({
    data: claims.map(({ memberId, correctsId, content }, index) => ({
      companyId,
      batchId: id,
      memberId,
      correctsId,
      number: numbers[index] ?? '',
      serviceDate: content.trips[0] ? new Date(content.trips[0].serviceDate) : batch.periodFrom,
      tripCount: content.trips.length,
      total: content.total,
    })),
    select: { id: true, number: true },
  });
  const idOf = new Map(saved.map((claim) => [claim.number, claim.id]));
  return { id, number, claimIds: numbers.map((name) => idOf.get(name) ?? '') };
}
