import {
  ratesSchema,
  type ClaimBatch,
  type ClaimBatchPage,
  type ClaimBatchQuery,
  type ClaimDownload,
  type ClaimForms,
  type ClaimPreview,
  type ClaimPreviewQuery,
  type ClaimSetupInput,
  type NewClaimBatchInput,
  type OpenedClaimBatch,
} from '@armoosa/contracts';
import { together, type Prisma, type Transaction } from '@armoosa/database';
import {
  addAmounts,
  CHARGED_STATUSES,
  claimPayerProblems,
  fillClaimForms,
  joinClaims,
  missingForClaims,
  prepareClaim,
  takesClaimChanges,
  toLocal,
  write837P,
  type ChargeLineType,
  type ClaimAnswerKind,
  type ClaimContent,
  type ClaimFacts,
  type ClaimFile,
  type ClaimRules,
  type ClaimTripProblem,
  type ClaimType,
} from '@armoosa/domain';
import { Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import type { Member } from '../auth/access.js';
import { conflict, invalid, notFound } from '../common/app-error.js';
import { decrypt } from '../common/encryption.js';
import { personName } from '../trips/trip-data.js';
import { lockBatch } from './claim-answer.service.js';
import { ClaimSetupService } from './claim-setup.service.js';
import {
  ACTIVE_CORRECTION,
  BATCH_QUERY,
  CANCELLATION,
  findBatch,
  saveBatch,
  type BatchRow,
} from './claim-store.js';
import { ClaimVoidService } from './claim-void.service.js';

const PAGE_SIZE = 50;
/** Claims that are printed at once. A browser is slow with hundreds of sheets. */
const FORM_PAGE_SIZE = 50;
/** More than a busy payer has in a month. Receivers refuse files with more than 5,000 claims. */
const MOST_TRIPS = 2000;
/** Nobody repairs more than this at once. */
const SHOWN_NOT_READY = 100;

const dayOf = (date: Date) => date.toISOString().slice(0, 10);
/** Opens a secret field of an authorization. */
const opened = (companyId: string, field: string, value: string | null) =>
  value && decrypt(value, `${companyId}:authorizations:${field}`);

const TRIP_INCLUDE = {
  member: true,
  authorization: true,
  levelOfService: { select: { isAmbulance: true } },
  pickupFacility: true,
  dropoffFacility: true,
  charge: {
    include: {
      lines: { orderBy: { position: 'asc' } },
      rateSchedule: true,
      correctsClaim: {
        include: {
          batch: { select: { payerId: true } },
          corrections: { where: CANCELLATION, select: { batch: { select: { sentAt: true } } } },
        },
      },
    },
  },
} as const satisfies Prisma.TripInclude;
type TripRow = Prisma.TripGetPayload<{ include: typeof TRIP_INCLUDE }>;
type PayerRow = Prisma.PayerGetPayload<Record<string, never>>;

const OTHER_CLAIM = {
  number: true,
  batchId: true,
  batch: { select: { isVoid: true } },
} as const satisfies Prisma.ClaimSelect;
const toOther = (claim: Prisma.ClaimGetPayload<{ select: typeof OTHER_CLAIM }> | null) =>
  claim && { number: claim.number, batchId: claim.batchId, isVoid: claim.batch.isVoid };

interface Counted {
  readonly claims: number;
  readonly trips: number;
  readonly total: string;
  readonly paid: string;
  readonly waiting: number;
  readonly refused: number;
}

function toBatch(row: BatchRow, counted: Counted): ClaimBatch {
  const state = counted.claims === 0 ? 'CANCELLED' : row.sentAt === null ? 'READY' : 'SENT';
  return {
    id: row.id,
    number: row.number,
    state: row.isTest ? 'TEST' : state,
    isVoid: row.isVoid,
    payerId: row.payerId,
    payerName: row.payer.name,
    from: dayOf(row.periodFrom),
    to: dayOf(row.periodTo),
    ...counted,
    savedBy: row.savedByName,
    savedAt: row.createdAt.toISOString(),
    sentAt: row.sentAt?.toISOString() ?? null,
  };
}

const toRules = (payer: PayerRow): ClaimRules => ({
  claimType: payer.claimType as ClaimType,
  payerIdentifier: payer.payerIdentifier,
  requiresAuthorization: payer.requiresAuthorization,
  claimPlaceLetters: payer.claimPlaceLetters,
  claimNightModifier: payer.claimNightModifier,
  claimTimes: payer.claimTimes,
  claimNeedsReferrer: payer.claimNeedsReferrer,
  claimDefaultDiagnosis: payer.claimDefaultDiagnosis,
});

/** Copied, so later changes of the set-up do not touch a saved file. */
function toSender(setup: ClaimSetupInput): object {
  const { street, unit, city, state, zip, ...sender } = setup;
  return { ...sender, address: { street, unit, city, state, zip } };
}

const toFilePayer = (payer: PayerRow): object => ({
  name: payer.name,
  identifier: payer.payerIdentifier,
  claimType: payer.claimType,
  placeOfService: payer.claimPlaceOfService,
  providerNumber: payer.claimProviderNumber,
  sendsAddresses: payer.claimAddresses,
});

interface Candidates {
  readonly payer: PayerRow;
  readonly setup: ClaimSetupInput;
  readonly currency: string;
  readonly timezone: string;
  readonly claims: readonly { readonly memberId: string; readonly content: ClaimContent }[];
  /** The claim that a trip corrects, by the id of the trip. */
  readonly corrected: ReadonlyMap<string, string>;
  /** The charges of these claims, by the id of their trip. */
  readonly charges: ReadonlyMap<string, string>;
  readonly notReady: readonly {
    readonly trip: TripRow;
    readonly problems: readonly ClaimTripProblem[];
  }[];
}

@Injectable()
export class ClaimService {
  constructor(
    private readonly audit: AuditService,
    private readonly setups: ClaimSetupService,
    private readonly voids: ClaimVoidService,
  ) {}

  list(member: Member, { state, page }: ClaimBatchQuery): Promise<ClaimBatchPage> {
    const { companyId } = member;
    const open = { some: { cancelReason: null } };
    const sentWith = (claim: Prisma.ClaimWhereInput) => ({
      isTest: false,
      sentAt: { not: null },
      claims: { some: { cancelReason: null, ...claim } },
    });
    const where: Prisma.ClaimBatchWhereInput = {
      companyId,
      ...{
        ALL: {},
        TEST: { isTest: true },
        READY: { isTest: false, sentAt: null, claims: open },
        SENT: sentWith({}),
        // An accepted cancellation is done.
        WAITING: sentWith({
          OR: [{ answer: null }, { answer: 'ACCEPTED', batch: { isVoid: false } }],
        }),
        REFUSED: sentWith({ answer: 'REFUSED' }),
        CANCELLED: { isTest: false, claims: { none: { cancelReason: null } } },
      }[state],
    };
    return member.run(async (tx) => {
      const [total, rows] = await together(
        () => tx.claimBatch.count({ where }),
        () =>
          tx.claimBatch.findMany({
            where,
            ...BATCH_QUERY,
            orderBy: { number: 'desc' },
            skip: (page - 1) * PAGE_SIZE,
            take: PAGE_SIZE,
          }),
      );
      const counts = await this.count(tx, companyId, rows);
      return { items: rows.map((row) => toBatch(row, counts(row.id))), total, pageSize: PAGE_SIZE };
    });
  }

  preview(member: Member, query: ClaimPreviewQuery): Promise<ClaimPreview> {
    return member.run(async (tx) => {
      const { payer, setup, claims, notReady } = await this.candidates(tx, member.companyId, query);
      return {
        claims: claims.length,
        trips: claims.reduce((count, { content }) => count + content.trips.length, 0),
        total: addAmounts(claims.map(({ content }) => content.total)),
        isTest: setup.isTest,
        missingSetup: missingForClaims(setup),
        payerProblems: claimPayerProblems(toRules(payer)),
        notReady: notReady.length,
        notReadyTrips: notReady.slice(0, SHOWN_NOT_READY).map(({ trip, problems }) => ({
          tripId: trip.id,
          tripNumber: trip.number,
          serviceDate: dayOf(trip.serviceDate),
          memberId: trip.memberId,
          memberName: personName(trip.member),
          problems: [...problems],
        })),
      };
    });
  }

  create(member: Member, input: NewClaimBatchInput): Promise<{ id: string }> {
    const { companyId } = member;
    const { payerId, from, to, expectedTotal, isTest } = input;
    return member.run(async (tx) => {
      // Corrections, invoices and other claims of the same trips wait, and then see this claim.
      await tx.$queryRaw`
        SELECT c.id FROM "trip_charge" c
        JOIN "trip" t ON t."company_id" = c."company_id" AND t.id = c."trip_id"
        WHERE c."company_id" = ${companyId}::uuid AND c."payer_id" = ${payerId}::uuid
          AND t."service_date" BETWEEN ${from}::date AND ${to}::date
        ORDER BY c.id FOR UPDATE OF c`;
      const { payer, setup, currency, timezone, claims, charges, corrected } =
        await this.candidates(tx, companyId, input);
      if (missingForClaims(setup).length > 0 || claimPayerProblems(toRules(payer)).length > 0) {
        throw conflict('claim_setup_missing', 'The set-up for claims is not complete');
      }
      if (claims.length === 0) {
        throw conflict('claim_empty', 'There is nothing to claim');
      }
      const total = addAmounts(claims.map(({ content }) => content.total));
      if (total !== expectedTotal || setup.isTest !== isTest) {
        throw conflict('claim_changed', 'A price or the set-up has just changed');
      }

      const { id, number, claimIds } = await saveBatch(tx, member, {
        payerId,
        isTest,
        isVoid: false,
        periodFrom: new Date(from),
        periodTo: new Date(to),
        currency,
        timezone,
        sender: toSender(setup),
        payer: toFilePayer(payer),
        claims: claims.map((claim) => ({
          ...claim,
          correctsId: corrected.get(claim.content.trips[0]?.tripId ?? '') ?? null,
        })),
      });
      if (!isTest) {
        const links = claims.flatMap(({ content }, index) =>
          content.trips.map(({ tripId }) => ({
            charge: charges.get(tripId),
            claim: claimIds[index],
          })),
        );
        // One statement for all trips, because every trip to the database takes time.
        await tx.$executeRaw`
          UPDATE "trip_charge" SET "claim_id" = link.claim, "updated_at" = now()
          FROM unnest(
            ${links.map(({ charge }) => charge)}::uuid[],
            ${links.map(({ claim }) => claim)}::uuid[]
          ) AS link(charge, claim)
          WHERE "trip_charge".id = link.charge AND "company_id" = ${companyId}::uuid`;
      }
      await this.audit.record(tx, member, {
        action: 'CREATE',
        entityType: 'claim_batch',
        entityId: id,
        after: { number, payerId, from, to, isTest, total, count: claims.length },
      });
      return { id };
    });
  }

  open(member: Member, id: string): Promise<OpenedClaimBatch> {
    const { companyId } = member;
    return member.run(async (tx) => {
      const { row, file } = await findBatch(tx, companyId, id);
      const counts = await this.count(tx, companyId, [row]);
      const claims = await tx.claim.findMany({
        where: { companyId, batchId: id },
        include: {
          answers: { orderBy: [{ answeredOn: 'asc' }, { id: 'asc' }] },
          corrects: { select: OTHER_CLAIM },
          corrections: {
            where: ACTIVE_CORRECTION,
            orderBy: { id: 'desc' },
            select: OTHER_CLAIM,
          },
        },
        orderBy: { number: 'asc' },
      });
      await this.audit.record(tx, member, {
        action: 'READ',
        entityType: 'claim_batch',
        entityId: id,
      });
      const contentOf = new Map(file.claims.map((claim) => [claim.number, claim]));
      return {
        batch: toBatch(row, counts(id)),
        currency: row.currency,
        takesChanges: takesClaimChanges(row.payer.claimType as ClaimType),
        claims: claims.map((claim) => {
          const content = contentOf.get(claim.number);
          const trips = content?.trips ?? [];
          const codes = trips.flatMap(({ lines }) =>
            lines.map(({ code, modifiers }) => [code, ...modifiers].join('-')),
          );
          return {
            id: claim.id,
            number: claim.number,
            memberName: content === undefined ? '' : personName(content.patient),
            serviceDate: dayOf(claim.serviceDate),
            tripNumbers: trips.map(({ tripNumber }) => tripNumber),
            codes: [...new Set(codes)],
            total: claim.total.toFixed(2),
            cancelReason: claim.cancelReason,
            isCorrected: claim.isCorrected,
            corrects: toOther(claim.corrects),
            correctedBy: toOther(claim.corrections[0] ?? null),
            answer: claim.answer as ClaimAnswerKind | null,
            paid: claim.paid.toFixed(2),
            payerNumber: claim.payerNumber,
            answers: claim.answers.map((answer) => ({
              id: answer.id,
              kind: answer.kind as ClaimAnswerKind,
              answeredOn: dayOf(answer.answeredOn),
              amount: answer.amount?.toFixed(2) ?? null,
              payerNumber: answer.payerNumber,
              reference: answer.reference,
              note: answer.note,
              savedBy: answer.savedByName,
              cancelReason: answer.cancelReason,
            })),
          };
        }),
      };
    });
  }

  /** The file for the payer or the clearinghouse, without cancelled claims. */
  download(member: Member, id: string): Promise<ClaimDownload> {
    return member.run(async (tx) => {
      const { row, file } = await this.findOpen(tx, member.companyId, id);
      await this.audit.record(tx, member, {
        action: 'READ',
        entityType: 'claim_file',
        entityId: id,
      });
      const name = `837P-${String(row.number).padStart(6, '0')}.txt`;
      return {
        // Payers want to see in the name that a file is a test.
        name: row.isTest ? `TEST-${name}` : row.isVoid ? `CANCEL-${name}` : name,
        content: write837P(file),
      };
    });
  }

  /** The text for the paper forms, without cancelled claims. */
  forms(member: Member, id: string, page: number): Promise<ClaimForms> {
    return member.run(async (tx) => {
      const { row, file } = await this.findOpen(tx, member.companyId, id);
      if (row.isTest) {
        // Nobody can see on paper that a claim is only a test.
        throw conflict('claim_forms_test', 'A test has no paper forms');
      }
      await this.audit.record(tx, member, {
        action: 'READ',
        entityType: 'claim_forms',
        entityId: id,
        after: { page },
      });
      // The address only tells where the paper goes, so it is the one of today.
      const { mailingAddress } = row.payer;
      const claims = file.claims.slice((page - 1) * FORM_PAGE_SIZE, page * FORM_PAGE_SIZE);
      return {
        number: row.number,
        payerName: file.payer.name,
        notes: [
          ...(mailingAddress === null ? (['payer_address'] as const) : []),
          ...(file.payer.claimType === 'CLAIM_MEDICARE' ? (['medicare_box_11'] as const) : []),
        ],
        total: file.claims.length,
        pageSize: FORM_PAGE_SIZE,
        forms: fillClaimForms({ ...file, claims }, mailingAddress).map((form) => ({
          ...form,
          marks: [...form.marks],
          byHand: [...form.byHand],
        })),
      };
    });
  }

  markSent(member: Member, id: string, isSent: boolean): Promise<void> {
    const { companyId } = member;
    return member.run(async (tx) => {
      const { isVoid } = await lockBatch(tx, companyId, id);
      const answered = { companyId, batchId: id, answers: { some: { cancelReason: null } } };
      if (!isSent && (await tx.claim.count({ where: answered })) > 0) {
        throw conflict('claim_has_answers', 'The payer has answered, so the file was sent');
      }
      const { count } = await tx.claimBatch.updateMany({
        where: {
          id,
          companyId,
          isTest: false,
          sentAt: isSent ? null : { not: null },
          claims: { some: { cancelReason: null } },
        },
        data: { sentAt: isSent ? new Date() : null },
      });
      if (count === 0) {
        throw await this.refusal(tx, companyId, id);
      }
      if (isVoid) {
        await this.voids.markSent(tx, companyId, id, isSent);
      }
      await this.audit.record(tx, member, {
        action: 'UPDATE',
        entityType: 'claim_batch',
        entityId: id,
        before: { isSent: !isSent },
        after: { isSent },
      });
    });
  }

  /** For wrong claims. Their trips can be corrected and billed again. Without `claimId`: all. */
  cancel(member: Member, id: string, claimId: string | null, reason: string): Promise<void> {
    const { companyId } = member;
    return member.run(async (tx) => {
      const { isVoid, isSent } = await lockBatch(tx, companyId, id);
      const wanted = {
        companyId,
        batchId: id,
        cancelReason: null,
        ...(claimId !== null && { id: claimId }),
      };
      if ((await tx.claim.count({ where: { ...wanted, paid: { gt: 0 } } })) > 0) {
        throw conflict('claim_paid', 'A paid claim can only be corrected');
      }
      const accepted = { ...wanted, answer: 'ACCEPTED' };
      if (isVoid && (await tx.claim.count({ where: accepted })) > 0) {
        throw conflict('claim_void_done', 'The payer has cancelled the claim');
      }
      const cancelled = await tx.claim.updateManyAndReturn({
        where: {
          ...wanted,
          batch: { isTest: false },
        },
        data: { cancelReason: reason },
        select: { id: true, number: true, correctsId: true },
      });
      if (cancelled.length === 0) {
        throw await this.refusal(tx, companyId, id);
      }
      if (isVoid && !isSent) {
        await this.voids.takeBack(
          tx,
          companyId,
          cancelled.flatMap(({ correctsId }) => correctsId ?? []),
        );
      }
      await tx.tripCharge.updateMany({
        where: { companyId, claimId: { in: cancelled.map((claim) => claim.id) } },
        data: { claimId: null },
      });
      await this.audit.recordMany(
        tx,
        member,
        cancelled.map((claim) => ({
          action: 'UPDATE',
          entityType: 'claim',
          entityId: claim.id,
          before: { number: claim.number, isCancelled: false },
          after: { number: claim.number, isCancelled: true },
          reason,
        })),
      );
    });
  }

  private async refusal(tx: Transaction, companyId: string, id: string): Promise<Error> {
    const known = await tx.claimBatch.count({ where: { id, companyId } });
    return known === 0
      ? notFound()
      : conflict('claim_step_not_allowed', 'Somebody may have just changed these claims');
  }

  /** Without the cancelled claims. */
  private async findOpen(
    tx: Transaction,
    companyId: string,
    id: string,
  ): Promise<{ row: BatchRow; file: ClaimFile }> {
    const { row, file } = await findBatch(tx, companyId, id);
    const open = await tx.claim.findMany({
      where: { companyId, batchId: id, cancelReason: null },
      select: { number: true },
    });
    if (open.length === 0) {
      throw conflict('claim_empty', 'All claims of this file are cancelled');
    }
    const numbers = new Set(open.map(({ number }) => number));
    const claims = file.claims.filter(({ number }) => numbers.has(number));
    return { row, file: { ...file, claims } };
  }

  /** Claims that are not cancelled. */
  private async count(
    tx: Transaction,
    companyId: string,
    batches: readonly Pick<BatchRow, 'id' | 'isVoid'>[],
  ): Promise<(id: string) => Counted> {
    const groups = await tx.claim.groupBy({
      by: ['batchId', 'answer'],
      where: { companyId, batchId: { in: batches.map(({ id }) => id) }, cancelReason: null },
      _count: true,
      _sum: { tripCount: true, total: true, paid: true },
    });
    const voids = new Set(batches.flatMap(({ id, isVoid }) => (isVoid ? [id] : [])));
    return (id) => {
      const own = groups.filter(({ batchId }) => batchId === id);
      const countOf = (...answers: (string | null)[]) =>
        own.reduce((sum, { answer, _count }) => sum + (answers.includes(answer) ? _count : 0), 0);
      return {
        claims: own.reduce((sum, { _count }) => sum + _count, 0),
        trips: own.reduce((sum, { _sum }) => sum + (_sum.tripCount ?? 0), 0),
        total: addAmounts(own.map(({ _sum }) => _sum.total?.toFixed(2) ?? '0')),
        paid: addAmounts(own.map(({ _sum }) => _sum.paid?.toFixed(2) ?? '0')),
        // An accepted cancellation is done.
        waiting: countOf(null, ...(voids.has(id) ? [] : ['ACCEPTED'])),
        refused: countOf('REFUSED'),
      };
    };
  }

  /** The finished trips of a payer that no invoice and no claim bills yet. */
  private async candidates(
    tx: Transaction,
    companyId: string,
    { payerId, from, to }: ClaimPreviewQuery,
  ): Promise<Candidates> {
    const [payer, setup, { currency, timezone }] = await together(
      () => tx.payer.findFirst({ where: { id: payerId, companyId } }),
      () => this.setups.load(tx, companyId),
      () => tx.companySettings.findUniqueOrThrow({ where: { companyId } }),
    );
    if (payer === null) {
      throw invalid({ payerId: 'unknown_reference' });
    }
    const rows = await tx.trip.findMany({
      where: {
        companyId,
        serviceDate: { gte: new Date(from), lte: new Date(to) },
        status: { in: [...CHARGED_STATUSES] },
        OR: [
          { payerId, charge: { is: null } },
          {
            charge: {
              payerId,
              currency,
              invoiceId: null,
              claimId: null,
              OR: [{ total: { gt: 0 } }, { isOutdated: true }],
            },
          },
        ],
      },
      include: TRIP_INCLUDE,
      orderBy: [{ serviceDate: 'asc' }, { pickedUpAt: 'asc' }, { number: 'asc' }],
      take: MOST_TRIPS + 1,
    });
    if (rows.length > MOST_TRIPS) {
      throw conflict('claim_too_long', `A file has at most ${MOST_TRIPS} trips`);
    }

    const rules = toRules(payer);
    const ready: { memberId: string; content: ClaimContent }[] = [];
    const problemsOf = new Map<string, readonly ClaimTripProblem[]>();
    const corrected = new Map<string, string>();
    for (const trip of rows) {
      const old = trip.charge?.correctsClaim;
      // A trip that another payer pays now has nothing to replace there.
      const former = old?.batch.payerId === payerId ? old : null;
      const cancellation = former?.corrections[0]?.batch;
      if (cancellation?.sentAt === null) {
        problemsOf.set(trip.id, ['cancellation']);
        continue;
      }
      // After a cancellation the payer has no claim any more that a new one could replace.
      const replaced = cancellation === undefined ? former : null;
      if (replaced) {
        corrected.set(trip.id, replaced.id);
      }
      const facts = this.facts(trip, timezone, replaced?.payerNumber ?? null);
      const { content, problems } = prepareClaim(facts, rules);
      if (content === null) {
        problemsOf.set(trip.id, problems);
      } else {
        ready.push({ memberId: trip.memberId, content });
      }
    }

    const joined = joinClaims(ready, payer.claimPerDay);
    const correctedBy = (content: ClaimContent) => corrected.get(content.trips[0]?.tripId ?? '');
    const all = await this.waitingTrips(tx, companyId, payerId, [...new Set(corrected.values())]);
    const claims = joined.filter(({ content }) => {
      const old = correctedBy(content);
      // Half of the trips would remove the other half at the payer.
      const isWhole = old === undefined || content.trips.length === all.get(old);
      if (!isWhole) {
        content.trips.forEach(({ tripId }) => problemsOf.set(tripId, ['correction']));
      }
      return isWhole;
    });
    return {
      payer,
      setup,
      currency,
      timezone,
      claims,
      corrected,
      charges: new Map(rows.flatMap(({ id, charge }) => (charge ? [[id, charge.id]] : []))),
      notReady: rows.flatMap((trip) => {
        const problems = problemsOf.get(trip.id);
        return problems === undefined ? [] : [{ trip, problems }];
      }),
    };
  }

  /** How many trips of each corrected claim wait for a new one, in any period. */
  private async waitingTrips(
    tx: Transaction,
    companyId: string,
    payerId: string,
    claimIds: string[],
  ): Promise<ReadonlyMap<string, number>> {
    if (claimIds.length === 0) {
      return new Map();
    }
    const groups = await tx.tripCharge.groupBy({
      by: ['correctsClaimId'],
      where: {
        companyId,
        payerId,
        correctsClaimId: { in: claimIds },
        claimId: null,
        invoiceId: null,
        trip: { status: { in: [...CHARGED_STATUSES] } },
        OR: [{ total: { gt: 0 } }, { isOutdated: true }],
      },
      _count: true,
    });
    return new Map(groups.map(({ correctsClaimId, _count }) => [correctsClaimId ?? '', _count]));
  }

  private facts(trip: TripRow, timezone: string, replaces: string | null): ClaimFacts {
    const { companyId, member, authorization, charge } = trip;
    const clock = (moment: Date | null) => moment && toLocal(moment, timezone).time;
    const schedule = charge?.rateSchedule;
    return {
      tripId: trip.id,
      tripNumber: trip.number,
      serviceDate: dayOf(trip.serviceDate),
      replaces,
      pickedUpAt: clock(trip.pickedUpAt),
      droppedOffAt: clock(trip.droppedOffAt),
      isAmbulance: trip.levelOfService.isAmbulance,
      member: { ...member, birthDate: member.birthDate && dayOf(member.birthDate) },
      authorization: authorization && {
        number: authorization.number,
        isOwnNumber: authorization.isOwnNumber,
        diagnoses: opened(companyId, 'diagnosisCodes', authorization.diagnosisCodes),
        referrer: {
          firstName: authorization.referrerFirstName,
          lastName: authorization.referrerLastName,
          npi: authorization.referrerNpi,
        },
        ambulance: {
          reason: authorization.ambulanceReason,
          conditions: opened(companyId, 'ambulanceConditions', authorization.ambulanceConditions),
          stretcherPurpose: opened(companyId, 'stretcherPurpose', authorization.stretcherPurpose),
        },
      },
      from: {
        label: trip.pickupLabel,
        address: trip.pickupAddress,
        facility: trip.pickupFacility,
      },
      to: {
        label: trip.dropoffLabel,
        address: trip.dropoffAddress,
        facility: trip.dropoffFacility,
      },
      charge: charge && {
        isOutdated: charge.isOutdated,
        loadedMiles: charge.loadedMiles.toFixed(2),
        waitBlockMinutes: ratesSchema.parse(charge.rates).waitBlockMinutes,
        lines: charge.lines.map(({ type, code, units, rate, amount }) => ({
          type: type as ChargeLineType,
          code,
          units: units.toFixed(2),
          rate: rate.toFixed(2),
          amount: amount.toFixed(2),
        })),
      },
      codes: {
        BASE: schedule?.baseCode ?? null,
        LOADED_MILES: schedule?.mileageCode ?? null,
        DEADHEAD_MILES: schedule?.deadheadCode ?? null,
        WAIT: schedule?.waitCode ?? null,
        ESCORT: schedule?.escortCode ?? null,
        NO_SHOW: schedule?.noShowCode ?? null,
        LATE_CANCEL: schedule?.noShowCode ?? null,
      },
    };
  }
}
