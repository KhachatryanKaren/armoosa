import {
  notBilledSchema,
  ratesSchema,
  type AnswerApprovalInput,
  type ChargePage,
  type ChargeQuery,
  type NotBilledReason,
  type OpenedCharge,
  type SaveChargeInput,
} from '@armoosa/contracts';
import { together, type Prisma, type Transaction } from '@armoosa/database';
import {
  calculateCharge,
  can,
  CHARGED_STATUSES,
  isCharged,
  isFinished,
  noShowProblem,
  waitedMinutes,
  type ApprovalStatus,
  type ChargeLineType,
  type MileRounding,
  type Rates,
} from '@armoosa/domain';
import { Injectable } from '@nestjs/common';
import { AuditService, changedValues, type AuditValues } from '../audit/audit.service.js';
import type { Member } from '../auth/access.js';
import { conflict, invalid, notFound } from '../common/app-error.js';
import { refuseBilled } from '../common/billed-trips.js';
import { isoOf, momentOf, searchFilter, toTrip, TRIP_INCLUDE } from '../trips/trip-data.js';

const PAGE_SIZE = 50;

const CHARGED_INCLUDE = {
  ...TRIP_INCLUDE,
  noShowReason: true,
  payer: {
    include: { rateSchedule: true, levelRates: { include: { rateSchedule: true } } },
  },
  charge: { include: { lines: { orderBy: { position: 'asc' } }, invoice: true, claim: true } },
  approvals: { where: { status: { not: 'EXPIRED' } }, orderBy: { id: 'desc' }, take: 1 },
} as const satisfies Prisma.TripInclude;
type ChargedRow = Prisma.TripGetPayload<{ include: typeof CHARGED_INCLUDE }>;
type ChargeRow = NonNullable<ChargedRow['charge']>;
type RateRow = Prisma.RateScheduleGetPayload<Record<string, never>>;

const toRates = (row: RateRow): Rates => ({
  baseFare: row.baseFare.toFixed(2),
  perLoadedMile: row.perLoadedMile.toFixed(2),
  perDeadheadMile: row.perDeadheadMile.toFixed(2),
  mileRounding: row.mileRounding as MileRounding,
  minimumFare: row.minimumFare.toFixed(2),
  freeWaitMinutes: row.freeWaitMinutes,
  perWaitMinute: row.perWaitMinute.toFixed(2),
  waitBlockMinutes: row.waitBlockMinutes,
  noShowFee: row.noShowFee.toFixed(2),
  lateCancelFee: row.lateCancelFee.toFixed(2),
  escortFee: row.escortFee.toFixed(2),
  baseCode: row.baseCode,
  mileageCode: row.mileageCode,
  waitCode: row.waitCode,
  deadheadCode: row.deadheadCode,
  escortCode: row.escortCode,
  noShowCode: row.noShowCode,
});

const toSummary = (charge: Omit<ChargeRow, 'lines' | 'invoice' | 'claim'>) => ({
  total: charge.total.toFixed(2),
  loadedMiles: charge.loadedMiles.toFixed(2),
  notBilledReason: notBilledSchema.nullable().parse(charge.notBilledReason),
  isOutdated: charge.isOutdated,
});

/** The values that the change history shows. */
const toValues = (charge: {
  readonly loadedMiles: { toString(): string };
  readonly deadheadMiles: { toString(): string };
  readonly waitMinutes: number;
  readonly total: { toString(): string };
  readonly rateName: string;
  readonly payerId: string;
  readonly notBilledReason: string | null;
}): AuditValues => ({
  loadedMiles: Number(charge.loadedMiles).toFixed(2),
  deadheadMiles: Number(charge.deadheadMiles).toFixed(2),
  waitMinutes: charge.waitMinutes,
  total: Number(charge.total).toFixed(2),
  rateName: charge.rateName,
  payerId: charge.payerId,
  notBilledReason: charge.notBilledReason,
});

interface Pricing {
  readonly problem: OpenedCharge['problem'];
  readonly notBilledReason: NotBilledReason | null;
  readonly source: {
    readonly payerId: string;
    readonly rateScheduleId: string;
    readonly rateName: string;
    readonly rates: Rates;
  } | null;
  readonly newRates: Rates | null;
  readonly waited: number | null;
}

@Injectable()
export class ChargeService {
  constructor(private readonly audit: AuditService) {}

  list(member: Member, { from, to, state, search, page }: ChargeQuery): Promise<ChargePage> {
    const { companyId } = member;
    const missing: Prisma.TripWhereInput = {
      status: { in: [...CHARGED_STATUSES] },
      charge: { is: null },
    };
    const where: Prisma.TripWhereInput = {
      companyId,
      serviceDate: {
        ...(from !== undefined && { gte: new Date(from) }),
        ...(to !== undefined && { lte: new Date(to) }),
      },
      AND: searchFilter(search),
      OR: {
        TODO: [missing, { charge: { isOutdated: true } }],
        APPROVAL: [{ approvals: { some: { status: 'ASKED' } } }],
        CHARGED: [{ charge: { isOutdated: false } }],
        // A trip that was cancelled by a correction can still have its old charge.
        ALL: [missing, { charge: { isNot: null } }],
      }[state],
    };
    return member.run(async (tx) => {
      const [total, rows, { _sum }, toApprove] = await together(
        () => tx.trip.count({ where }),
        () =>
          tx.trip.findMany({
            where,
            include: { ...TRIP_INCLUDE, charge: true },
            orderBy: [{ serviceDate: 'asc' }, { pickupAt: 'asc' }, { number: 'asc' }],
            skip: (page - 1) * PAGE_SIZE,
            take: PAGE_SIZE,
          }),
        () =>
          tx.tripCharge.aggregate({
            where: { companyId, isOutdated: false, trip: where },
            _sum: { total: true },
          }),
        async () =>
          can(member, 'tripCorrections:edit')
            ? tx.noShowApproval.count({
                where: { companyId, status: 'ASKED', askedById: { not: member.userId } },
              })
            : 0,
      );
      return {
        toApprove,
        items: rows.map(({ charge, ...row }) => ({
          trip: toTrip(row),
          charge: charge && toSummary(charge),
        })),
        total,
        pageSize: PAGE_SIZE,
        sum: _sum.total?.toFixed(2) ?? '0.00',
      };
    });
  }

  open(member: Member, tripId: string): Promise<OpenedCharge> {
    return member.run(async (tx) => {
      const row = await this.find(tx, member.companyId, tripId);
      const { problem, notBilledReason, source, newRates, waited } = await this.price(tx, row);
      await this.audit.record(tx, member, {
        action: 'READ',
        entityType: 'trip',
        entityId: tripId,
      });
      const { charge } = row;
      const approval = row.approvals[0];
      const last = charge === null ? await this.lastOnSameRoute(tx, row) : null;
      return {
        trip: toTrip(row),
        pickedUpAt: isoOf(row.pickedUpAt),
        droppedOffAt: isoOf(row.droppedOffAt),
        noShowReason: row.noShowReason?.label ?? null,
        problem,
        notBilledReason,
        rateName: source?.rateName ?? null,
        rates: source?.rates ?? null,
        newRates,
        charge: charge && {
          ...toSummary(charge),
          deadheadMiles: charge.deadheadMiles.toFixed(2),
          waitMinutes: charge.waitMinutes,
          lines: charge.lines.map(({ type, code, units, rate, amount }) => ({
            type: type as ChargeLineType,
            code,
            units: units.toFixed(2),
            rate: rate.toFixed(2),
            amount: amount.toFixed(2),
          })),
          savedBy: charge.savedByName,
          savedAt: charge.updatedAt.toISOString(),
        },
        approval:
          approval === undefined
            ? null
            : {
                status: approval.status as Exclude<ApprovalStatus, 'EXPIRED'>,
                reason: approval.reason,
                askedBy: approval.askedByName,
                askedAt: approval.createdAt.toISOString(),
                isOwn: approval.askedById === member.userId,
                answeredBy: approval.answeredByName,
                answer: approval.answer,
              },
        invoice: charge?.invoice
          ? {
              id: charge.invoice.id,
              number: charge.invoice.number,
              isLocked: charge.invoice.status !== 'DRAFT',
            }
          : null,
        claim: charge?.claim
          ? { batchId: charge.claim.batchId, number: charge.claim.number }
          : null,
        suggestion: {
          loadedMiles: last?.loadedMiles.toFixed(2) ?? null,
          milesFrom: last?.trip.serviceDate.toISOString().slice(0, 10) ?? null,
          waitMinutes: row.status === 'COMPLETED' ? waited : null,
        },
      };
    });
  }

  save(member: Member, tripId: string, input: SaveChargeInput): Promise<void> {
    const { companyId } = member;
    return member.run(async (tx) => {
      // A correction of the same trip waits until the charge is saved.
      await tx.$queryRaw`SELECT id FROM "trip" WHERE id = ${tripId}::uuid FOR UPDATE`;
      await refuseBilled(tx, companyId, tripId);
      const row = await this.find(tx, companyId, tripId);
      const { problem, notBilledReason, source, newRates } = await this.price(tx, row);
      if (source === null) {
        throw conflict(problem ?? 'no_rate', 'The trip has no price list');
      }
      const rates = input.useNewRates && newRates !== null ? newRates : source.rates;

      const driven = row.status === 'COMPLETED';
      if (driven && Number(rates.perLoadedMile) > 0 && Number(input.loadedMiles) === 0) {
        throw invalid({ loadedMiles: 'missing' });
      }
      const facts = {
        loadedMiles: driven ? input.loadedMiles : '0',
        deadheadMiles: driven ? input.deadheadMiles : '0',
        waitMinutes: driven ? input.waitMinutes : 0,
      };
      const { lines, total } = calculateCharge(
        {
          ...facts,
          status: row.status,
          escorts: row.escorts,
          noShowProblem: notBilledReason === 'cancelled' ? null : notBilledReason,
        },
        rates,
      );
      if (total !== input.expectedTotal) {
        throw conflict('charge_changed', 'The prices or the trip have just changed');
      }

      const { currency } = await tx.companySettings.findUniqueOrThrow({ where: { companyId } });
      const data = {
        ...facts,
        payerId: source.payerId,
        rateScheduleId: source.rateScheduleId,
        rateName: source.rateName,
        rates: { ...rates },
        currency,
        notBilledReason,
        total,
        isOutdated: false,
        savedByName: member.actorName,
      };
      const saved = row.charge;
      const draft = saved?.invoice;
      // A draft is for one payer, one period and one currency, and has no free trips.
      const leavesDraft =
        draft != null &&
        (draft.payerId !== data.payerId ||
          draft.currency !== currency ||
          row.serviceDate < draft.periodFrom ||
          row.serviceDate > draft.periodTo ||
          Number(total) === 0);
      const { id } = await tx.tripCharge.upsert({
        where: { companyId_tripId: { companyId, tripId } },
        create: { ...data, companyId, tripId },
        update: { ...data, ...(leavesDraft && { invoiceId: null }) },
      });
      await tx.tripChargeLine.deleteMany({ where: { companyId, chargeId: id } });
      await tx.tripChargeLine.createMany({
        data: lines.map((line, index) => ({
          ...line,
          companyId,
          chargeId: id,
          position: index + 1,
        })),
      });

      const after = toValues(data);
      const changes = saved === null ? { after } : changedValues(toValues(saved), after);
      if (changes !== null) {
        await this.audit.record(tx, member, {
          action: saved === null ? 'CREATE' : 'UPDATE',
          entityType: 'trip_charge',
          entityId: id,
          ...changes,
        });
      }
    });
  }

  /** Only for a payer that pays with an approval when no arrival was saved. */
  askApproval(member: Member, tripId: string, reason: string): Promise<void> {
    const { companyId } = member;
    return member.run(async (tx) => {
      const row = await this.lock(tx, companyId, tripId);
      const { notBilledReason } = await this.price(tx, row);
      if (notBilledReason !== 'needs_approval') {
        throw conflict('approval_not_needed', 'This no-show does not wait for an approval');
      }
      if (row.approvals[0]?.status === 'ASKED') {
        throw conflict('approval_asked', 'Somebody has asked already');
      }
      const { id } = await tx.noShowApproval.create({
        data: {
          companyId,
          tripId,
          status: 'ASKED',
          reason,
          askedById: member.userId,
          askedByName: member.actorName,
        },
      });
      await this.audit.record(tx, member, {
        action: 'CREATE',
        entityType: 'no_show_approval',
        entityId: id,
        after: { tripId, status: 'ASKED' },
        reason,
      });
    });
  }

  answerApproval(
    member: Member,
    tripId: string,
    { approve, answer }: AnswerApprovalInput,
  ): Promise<void> {
    const { companyId } = member;
    return member.run(async (tx) => {
      const { approvals } = await this.lock(tx, companyId, tripId);
      const [approval] = approvals;
      if (approval?.status !== 'ASKED') {
        throw conflict('approval_answered', 'There is no open question');
      }
      if (approval.askedById === member.userId) {
        throw conflict('approval_own', 'Nobody can answer their own question');
      }
      const status = approve ? 'APPROVED' : 'REFUSED';
      await tx.noShowApproval.update({
        where: { id: approval.id, companyId },
        data: {
          status,
          answer,
          answeredById: member.userId,
          answeredByName: member.actorName,
        },
      });
      if (approve) {
        // A price that was saved as zero before needs a check now.
        await tx.tripCharge.updateMany({
          where: { companyId, tripId },
          data: { isOutdated: true },
        });
      }
      await this.audit.record(tx, member, {
        action: 'UPDATE',
        entityType: 'no_show_approval',
        entityId: approval.id,
        before: { tripId, status: 'ASKED' },
        after: { tripId, status },
        ...(answer !== null && { reason: answer }),
      });
    });
  }

  /** Corrections, prices and approvals of the same trip wait for each other. */
  private async lock(tx: Transaction, companyId: string, tripId: string): Promise<ChargedRow> {
    await tx.$queryRaw`SELECT id FROM "trip" WHERE id = ${tripId}::uuid FOR UPDATE`;
    return this.find(tx, companyId, tripId);
  }

  private async find(tx: Transaction, companyId: string, tripId: string): Promise<ChargedRow> {
    const row = await tx.trip.findFirst({
      where: { id: tripId, companyId },
      include: CHARGED_INCLUDE,
    });
    if (row === null) {
      throw notFound();
    }
    if (!isFinished(row.status) || (!isCharged(row.status) && row.charge === null)) {
      throw conflict('nothing_to_charge', 'Only a finished trip has a price');
    }
    return row;
  }

  /** Which prices count for the trip, and whether it can be billed at all. */
  private async price(tx: Transaction, row: ChargedRow): Promise<Pricing> {
    const { charge, payer } = row;
    const saved = charge && {
      payerId: charge.payerId,
      rateScheduleId: charge.rateScheduleId,
      rateName: charge.rateName,
      rates: ratesSchema.parse(charge.rates),
    };
    if (!isCharged(row.status)) {
      // Cancelled by a correction: only the saved charge has to become zero.
      return {
        problem: null,
        notBilledReason: 'cancelled',
        source: saved,
        newRates: null,
        waited: null,
      };
    }

    const { waited, notBilledReason } = await this.waiting(tx, row);
    const special = payer?.levelRates.find(
      ({ levelOfServiceId }) => levelOfServiceId === row.levelOfServiceId,
    );
    const schedule = special?.rateSchedule ?? payer?.rateSchedule ?? null;
    if (payer === null || schedule === null) {
      const problem = payer === null ? 'no_payer' : 'no_rate';
      return { problem, notBilledReason, source: null, newRates: null, waited };
    }
    const rates = toRates(schedule);
    const isSame = saved?.payerId === payer.id && saved.rateScheduleId === schedule.id;
    if (saved === null || !isSame) {
      const source = {
        payerId: payer.id,
        rateScheduleId: schedule.id,
        rateName: schedule.name,
        rates,
      };
      return { problem: null, notBilledReason, source, newRates: null, waited };
    }
    const names = Object.keys(rates) as (keyof Rates)[];
    const differ = names.some((name) => rates[name] !== saved.rates[name]);
    return {
      problem: null,
      notBilledReason,
      source: saved,
      newRates: differ ? rates : null,
      waited,
    };
  }

  private async waiting(
    tx: Transaction,
    row: ChargedRow,
  ): Promise<Pick<Pricing, 'waited' | 'notBilledReason'>> {
    const { companyId, id: tripId, payer, pickupAt, pickupUntil } = row;
    const lastStep = (where: Prisma.TripEventWhereInput) =>
      tx.tripEvent.findFirst({ where: { companyId, tripId, ...where }, orderBy: { id: 'desc' } });
    // The same status twice is a change of the driver and not an arrival.
    const arrival = await lastStep({ toStatus: 'ARRIVED', fromStatus: { not: 'ARRIVED' } });
    const arrivedAt = arrival && momentOf(arrival);
    if (row.status !== 'NO_SHOW' || payer === null) {
      return {
        waited: waitedMinutes(arrivedAt, pickupAt, row.pickedUpAt),
        notBilledReason: null,
      };
    }
    const left = await lastStep({ fromStatus: 'ARRIVED', toStatus: 'NO_SHOW' });
    const settings = await tx.companySettings.findUniqueOrThrow({ where: { companyId } });
    return {
      waited: null,
      notBilledReason: noShowProblem(
        {
          paysNoShow: payer.paysNoShow,
          reasonBillable: row.noShowReason?.billable ?? false,
          minWaitMinutes: payer.noShowMinWaitMinutes ?? settings.noShowWaitMinutes,
          waitFrom: payer.noShowWaitFrom,
          lateGraceMinutes: payer.noShowLateGraceMinutes,
          evidence: payer.noShowEvidence,
          withoutArrival: payer.noShowWithoutArrival,
          isApproved: row.approvals[0]?.status === 'APPROVED',
        },
        { arrivedAt, leftAt: left && momentOf(left), pickupAt, pickupUntil },
        { hasLocation: arrival?.latitude != null, hasCall: left?.calledAt != null },
      ),
    };
  }

  /** The last charged trip between the same two addresses. Stops would make it longer. */
  private lastOnSameRoute(tx: Transaction, row: ChargedRow) {
    const { companyId, pickupAddress, dropoffAddress, stops } = row;
    if (row.status !== 'COMPLETED' || stops.length > 0) {
      return null;
    }
    return tx.tripCharge.findFirst({
      where: {
        companyId,
        loadedMiles: { gt: 0 },
        trip: { pickupAddress, dropoffAddress, stops: { none: {} } },
      },
      include: { trip: true },
      orderBy: { updatedAt: 'desc' },
    });
  }
}
