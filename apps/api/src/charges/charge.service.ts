import {
  MAX_CHARGES_AT_ONCE,
  notBilledSchema,
  ratesSchema,
  type AnswerApprovalInput,
  type ChargePage,
  type ChargeQuery,
  type NotBilledReason,
  type OpenedCharge,
  type ReadyChargeQuery,
  type ReadyCharges,
  type SaveChargeInput,
  type SaveChargesInput,
} from '@armoosa/contracts';
import { Prisma, together, type Transaction } from '@armoosa/database';
import {
  calculateCharge,
  can,
  CHARGED_STATUSES,
  isCharged,
  isFinished,
  noShowProblem,
  odometerMiles,
  waitedMinutes,
  type ApprovalStatus,
  type ChargeLine,
  type ChargeLineType,
  type MileRounding,
  type Rates,
  type TripStatus,
} from '@armoosa/domain';
import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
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

type Milestone = Prisma.TripEventGetPayload<object>;
/** What the prices of some trips depend on, loaded together. */
interface Facts {
  readonly arrivals: ReadonlyMap<string, Milestone>;
  /** The driver left without the passenger. */
  readonly departures: ReadonlyMap<string, Milestone>;
  readonly noShowWaitMinutes: number;
  readonly currency: string;
}
interface Route {
  readonly pickupAddress: string;
  readonly dropoffAddress: string;
}
interface LastRide extends Route {
  readonly miles: string;
  readonly day: string;
}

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

const IN_ORDER: Prisma.TripOrderByWithRelationInput[] = [
  { serviceDate: 'asc' },
  { pickupAt: 'asc' },
  { number: 'asc' },
];

const daysOf = (from: string | undefined, to: string | undefined) => ({
  ...(from !== undefined && { gte: new Date(from) }),
  ...(to !== undefined && { lte: new Date(to) }),
});

const toLineRows = (companyId: string, chargeId: string, lines: readonly ChargeLine[]) =>
  lines.map((line, index) => ({ ...line, companyId, chargeId, position: index + 1 }));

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
      serviceDate: daysOf(from, to),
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
            orderBy: IN_ORDER,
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
      const { problem, notBilledReason, source, newRates, waited } = this.price(
        row,
        await this.facts(tx, member.companyId, [tripId]),
      );
      await this.audit.record(tx, member, {
        action: 'READ',
        entityType: 'trip',
        entityId: tripId,
      });
      const { charge } = row;
      const approval = row.approvals[0];
      const lastRide = await this.lastRides(tx, member.companyId, charge === null ? [row] : []);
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
        suggestion: this.suggest(row, waited, lastRide),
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
      const facts = await this.facts(tx, companyId, [tripId]);
      const { data, lines } = this.calculate(member, row, facts, input);
      const saved = row.charge;
      const draft = saved?.invoice;
      // A draft is for one payer, one period and one currency, and has no free trips.
      const leavesDraft =
        draft != null &&
        (draft.payerId !== data.payerId ||
          draft.currency !== data.currency ||
          row.serviceDate < draft.periodFrom ||
          row.serviceDate > draft.periodTo ||
          Number(data.total) === 0);
      const { id } = await tx.tripCharge.upsert({
        where: { companyId_tripId: { companyId, tripId } },
        create: { ...data, companyId, tripId },
        update: { ...data, ...(leavesDraft && { invoiceId: null }) },
      });
      await tx.tripChargeLine.deleteMany({ where: { companyId, chargeId: id } });
      await tx.tripChargeLine.createMany({
        data: toLineRows(companyId, id, lines),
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

  /** Trips without a price that need nothing but the miles. The rest has to be opened. */
  ready(member: Member, { from, to, search }: ReadyChargeQuery): Promise<ReadyCharges> {
    const { companyId } = member;
    const where: Prisma.TripWhereInput = {
      companyId,
      status: { in: [...CHARGED_STATUSES] },
      charge: { is: null },
      serviceDate: daysOf(from, to),
      AND: searchFilter(search),
    };
    return member.run(async (tx) => {
      const [total, rows] = await together(
        () => tx.trip.count({ where }),
        () =>
          tx.trip.findMany({
            where,
            include: CHARGED_INCLUDE,
            orderBy: IN_ORDER,
            take: MAX_CHARGES_AT_ONCE,
          }),
      );
      const facts = await this.facts(
        tx,
        companyId,
        rows.map(({ id }) => id),
      );
      const lastRide = await this.lastRides(tx, companyId, rows);
      const items = rows.flatMap((row) => {
        const { source, notBilledReason, waited } = this.price(row, facts);
        // Somebody can still ask for an approval, and a saved price of zero would hide that.
        return source === null || notBilledReason === 'needs_approval'
          ? []
          : [
              {
                trip: toTrip(row),
                rates: source.rates,
                notBilledReason,
                suggestion: this.suggest(row, waited, lastRide),
              },
            ];
      });
      return { items, others: rows.length - items.length, later: total - rows.length };
    });
  }

  /** Saves the first prices of many trips. One change by somebody else stops all of them. */
  saveMany(member: Member, { items }: SaveChargesInput): Promise<void> {
    const { companyId } = member;
    const ids = items.map(({ tripId }) => tripId);
    return member.run(async (tx) => {
      // Always in the same order, so two people never wait for each other.
      await tx.$queryRaw`
        SELECT id FROM "trip" WHERE id = ANY(${ids}::uuid[]) ORDER BY id FOR UPDATE`;
      const found = await tx.trip.findMany({
        where: { companyId, id: { in: ids } },
        include: CHARGED_INCLUDE,
      });
      const rows = new Map(found.map((row) => [row.id, row]));
      const facts = await this.facts(tx, companyId, ids);
      const charges = items.map(({ tripId, ...input }) => {
        const row = rows.get(tripId);
        if (row === undefined) {
          throw notFound();
        }
        if (row.charge !== null || !isCharged(row.status)) {
          throw conflict('charge_changed', 'One of the trips has just changed');
        }
        const values = { ...input, deadheadMiles: '0', useNewRates: false };
        const charge = this.calculate(member, row, facts, values);
        if (charge.data.notBilledReason === 'needs_approval') {
          throw conflict('charge_changed', 'One of the trips waits for an approval now');
        }
        return { id: randomUUID(), tripId, ...charge };
      });
      await tx.tripCharge.createMany({
        data: charges.map(({ id, tripId, data }) => ({ ...data, id, companyId, tripId })),
      });
      await tx.tripChargeLine.createMany({
        data: charges.flatMap(({ id, lines }) => toLineRows(companyId, id, lines)),
      });
      await this.audit.recordMany(
        tx,
        member,
        charges.map(({ id, data }) => ({
          action: 'CREATE',
          entityType: 'trip_charge',
          entityId: id,
          after: toValues(data),
        })),
      );
    });
  }

  /** Only for a payer that pays with an approval when no arrival was saved. */
  askApproval(member: Member, tripId: string, reason: string): Promise<void> {
    const { companyId } = member;
    return member.run(async (tx) => {
      const row = await this.lock(tx, companyId, tripId);
      const { notBilledReason } = this.price(row, await this.facts(tx, companyId, [tripId]));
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
  private price(row: ChargedRow, facts: Facts): Pricing {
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

    const { waited, notBilledReason } = this.waiting(row, facts);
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

  private waiting(
    row: ChargedRow,
    { arrivals, departures, noShowWaitMinutes }: Facts,
  ): Pick<Pricing, 'waited' | 'notBilledReason'> {
    const { payer, pickupAt, pickupUntil } = row;
    const arrival = arrivals.get(row.id);
    const arrivedAt = arrival === undefined ? null : momentOf(arrival);
    if (row.status !== 'NO_SHOW' || payer === null) {
      return {
        waited: waitedMinutes(arrivedAt, pickupAt, row.pickedUpAt),
        notBilledReason: null,
      };
    }
    const left = departures.get(row.id);
    return {
      waited: null,
      notBilledReason: noShowProblem(
        {
          paysNoShow: payer.paysNoShow,
          reasonBillable: row.noShowReason?.billable ?? false,
          minWaitMinutes: payer.noShowMinWaitMinutes ?? noShowWaitMinutes,
          waitFrom: payer.noShowWaitFrom,
          lateGraceMinutes: payer.noShowLateGraceMinutes,
          evidence: payer.noShowEvidence,
          withoutArrival: payer.noShowWithoutArrival,
          isApproved: row.approvals[0]?.status === 'APPROVED',
        },
        { arrivedAt, leftAt: left === undefined ? null : momentOf(left), pickupAt, pickupUntil },
        { hasLocation: arrival?.latitude != null, hasCall: left?.calledAt != null },
      ),
    };
  }

  /** The price with these miles and minutes. Refused when the person saw another one. */
  private calculate(member: Member, row: ChargedRow, facts: Facts, input: SaveChargeInput) {
    const { problem, notBilledReason, source, newRates } = this.price(row, facts);
    if (source === null) {
      throw conflict(problem ?? 'no_rate', 'The trip has no price list');
    }
    const rates = input.useNewRates && newRates !== null ? newRates : source.rates;

    const driven = row.status === 'COMPLETED';
    if (driven && Number(rates.perLoadedMile) > 0 && Number(input.loadedMiles) === 0) {
      throw invalid({ loadedMiles: 'missing' });
    }
    const ride = {
      loadedMiles: driven ? input.loadedMiles : '0',
      deadheadMiles: driven ? input.deadheadMiles : '0',
      waitMinutes: driven ? input.waitMinutes : 0,
    };
    const { lines, total } = calculateCharge(
      {
        ...ride,
        status: row.status,
        escorts: row.escorts,
        noShowProblem: notBilledReason === 'cancelled' ? null : notBilledReason,
      },
      rates,
    );
    if (total !== input.expectedTotal) {
      throw conflict('charge_changed', 'The prices or the trip have just changed');
    }
    const data = {
      ...ride,
      payerId: source.payerId,
      rateScheduleId: source.rateScheduleId,
      rateName: source.rateName,
      rates: { ...rates },
      currency: facts.currency,
      notBilledReason,
      total,
      isOutdated: false,
      savedByName: member.actorName,
    };
    return { data, lines };
  }

  private async facts(
    tx: Transaction,
    companyId: string,
    tripIds: readonly string[],
  ): Promise<Facts> {
    const [{ noShowWaitMinutes, currency }, steps] = await together(
      () => tx.companySettings.findUniqueOrThrow({ where: { companyId } }),
      () =>
        tx.tripEvent.findMany({
          where: {
            companyId,
            tripId: { in: [...tripIds] },
            OR: [
              // The same status twice is a change of the driver and not an arrival.
              { toStatus: 'ARRIVED', fromStatus: { not: 'ARRIVED' } },
              { toStatus: 'NO_SHOW', fromStatus: 'ARRIVED' },
            ],
          },
          orderBy: { id: 'asc' },
        }),
    );
    // Of each trip the last one counts.
    const last = (status: TripStatus) =>
      new Map(
        steps.filter(({ toStatus }) => toStatus === status).map((step) => [step.tripId, step]),
      );
    return {
      arrivals: last('ARRIVED'),
      departures: last('NO_SHOW'),
      noShowWaitMinutes,
      currency,
    };
  }

  private suggest(
    row: ChargedRow,
    waited: number | null,
    lastRide: (route: Route) => LastRide | undefined,
  ): OpenedCharge['suggestion'] {
    if (row.status !== 'COMPLETED') {
      return { loadedMiles: null, milesBy: null, milesFrom: null, waitMinutes: null };
    }
    const driven = odometerMiles(row.pickupOdometer, row.dropoffOdometer);
    const last = row.stops.length === 0 ? lastRide(row) : undefined;
    const miles =
      row.payerMiles !== null
        ? ({ loadedMiles: row.payerMiles.toFixed(2), milesBy: 'payer' } as const)
        : driven !== null && driven > 0
          ? ({ loadedMiles: driven.toFixed(2), milesBy: 'odometer' } as const)
          : last !== undefined
            ? ({ loadedMiles: last.miles, milesBy: 'route' } as const)
            : { loadedMiles: null, milesBy: null };
    return {
      ...miles,
      milesFrom: miles.milesBy === 'route' ? (last?.day ?? null) : null,
      waitMinutes: waited,
    };
  }

  /** The last charged trips between the same two addresses. Stops would make them longer. */
  private async lastRides(tx: Transaction, companyId: string, routes: readonly Route[]) {
    const keyOf = (route: Route) => JSON.stringify([route.pickupAddress, route.dropoffAddress]);
    const asked = [...new Map(routes.map((route) => [keyOf(route), route])).values()].map(
      ({ pickupAddress, dropoffAddress }) => Prisma.sql`(${pickupAddress}, ${dropoffAddress})`,
    );
    const rides =
      asked.length === 0
        ? []
        : await tx.$queryRaw<LastRide[]>`
          SELECT DISTINCT ON (t."pickup_address", t."dropoff_address")
            t."pickup_address" AS "pickupAddress",
            t."dropoff_address" AS "dropoffAddress",
            c."loaded_miles"::text AS "miles",
            t."service_date"::text AS "day"
          FROM "trip_charge" c
          JOIN "trip" t ON t."company_id" = c."company_id" AND t."id" = c."trip_id"
          WHERE c."company_id" = ${companyId}::uuid
            AND c."loaded_miles" > 0
            AND (t."pickup_address", t."dropoff_address") IN (${Prisma.join(asked)})
            AND NOT EXISTS (
              SELECT 1 FROM "trip_stop" s
              WHERE s."company_id" = t."company_id" AND s."trip_id" = t."id"
            )
          ORDER BY t."pickup_address", t."dropoff_address", c."updated_at" DESC`;
    const byRoute = new Map(rides.map((ride) => [keyOf(ride), ride]));
    return (route: Route) => byRoute.get(keyOf(route));
  }
}
