import {
  MAX_DAYS_AHEAD,
  type CancelledPlanned,
  type CancelPlannedInput,
  type CreatedPlanned,
  type TripInput,
} from '@armoosa/contracts';
import { isUniqueViolation, type Prisma, type Transaction } from '@armoosa/database';
import {
  addMinutes,
  cancelStatus,
  PLANNED_STATUSES,
  scheduledDays,
  toLocal,
  toMoment,
} from '@armoosa/domain';
import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { AuditService, type AuditActor } from '../audit/audit.service.js';
import type { Member } from '../auth/access.js';
import { conflict, invalid, notFound } from '../common/app-error.js';
import { decrypt } from '../common/encryption.js';
import { toReturnInput, toTripData, type CompanyRules } from '../trips/trip-data.js';

const DAY_MINUTES = 24 * 60;

type StandingOrder = Prisma.StandingOrderGetPayload<{ include: { member: true } }>;
type NewTrip = Prisma.TripCreateManyInput & { id: string };

interface Period {
  readonly rules: CompanyRules;
  readonly now: Date;
  readonly today: string;
}

const dayOf = (date: Date) => date.toISOString().slice(0, 10);
const keyOf = (planId: string, day: Date) => `${planId} ${dayOf(day)}`;

/** Days of the plan that have not been used yet, judged by the moment when the work would end. */
function openDays(
  plan: {
    readonly weekdays: readonly string[];
    readonly validFrom: Date;
    readonly validTo: Date | null;
  },
  until: string,
  { now, today }: Period,
  endOf: (day: string) => Date,
): Date[] {
  const { weekdays, validFrom, validTo } = plan;
  return scheduledDays(
    { weekdays, validFrom: dayOf(validFrom), validTo: validTo && dayOf(validTo) },
    today,
    until,
  )
    .filter((day) => endOf(day) > now)
    .map((day) => new Date(day));
}

/** Creates trips and runs from repeating plans. Asking again only adds what is missing. */
@Injectable()
export class ScheduleService {
  constructor(private readonly audit: AuditService) {}

  createTrips(member: Member, until: string): Promise<CreatedPlanned> {
    const { companyId } = member;
    return member.run(async (tx) => {
      const period = await this.period(tx, companyId, until);
      const { rules } = period;
      const orders = await tx.standingOrder.findMany({
        where: this.activeUntil(companyId, until, period),
        include: { member: true },
        orderBy: [{ pickupTime: 'asc' }, { id: 'asc' }],
      });
      const active = orders.filter((order) => order.member.status === 'ACTIVE');

      // Saving a day first decides who creates its trips when two people ask at the same moment.
      const days = await tx.standingOrderDay.createManyAndReturn({
        data: active.flatMap((order) =>
          openDays(order, until, period, (day) =>
            toMoment(day, order.pickupTime, rules.timezone),
          ).map((day) => ({ companyId, standingOrderId: order.id, day })),
        ),
        skipDuplicates: true,
      });
      const isNew = new Set(days.map((row) => keyOf(row.standingOrderId, row.day)));

      // Day by day, so the numbers of the trips follow the calendar.
      const trips = [...new Set(days.map(({ day }) => dayOf(day)))]
        .sort()
        .flatMap((day) =>
          active
            .filter((order) => isNew.has(keyOf(order.id, new Date(day))))
            .flatMap((order) => this.tripsOf(order, day, rules)),
        );
      await this.saveTrips(tx, member, trips);
      await this.record(tx, member, 'created_trips', trips.length, until);
      return {
        created: trips.length,
        skipped: orders
          .filter((order) => !active.includes(order))
          .map(({ member: { firstName, lastName } }) => ({
            name: `${firstName} ${lastName}`,
            day: null,
            reason: 'member_not_active',
          })),
      };
    });
  }

  /** For a person, or for the product itself every night. */
  async createRuns(
    member: AuditActor & Pick<Member, 'run'>,
    until: string,
  ): Promise<CreatedPlanned> {
    const { companyId } = member;
    try {
      return await member.run(async (tx) => {
        const period = await this.period(tx, companyId, until);
        const { timezone } = period.rules;
        const schedules = await tx.runSchedule.findMany({
          where: this.activeUntil(companyId, until, period),
          orderBy: { name: 'asc' },
        });
        const inPeriod = { gte: new Date(period.today), lte: new Date(until) };
        const used = await tx.runScheduleDay.findMany({ where: { companyId, day: inPeriod } });
        const isUsed = new Set(used.map((row) => keyOf(row.runScheduleId, row.day)));
        const planned = schedules.flatMap((schedule) =>
          openDays(schedule, until, period, (day) => {
            const end = toMoment(day, schedule.endTime, timezone);
            // A night run ends on the next day.
            return schedule.endTime > schedule.startTime ? end : addMinutes(end, DAY_MINUTES);
          })
            .filter((day) => !isUsed.has(keyOf(schedule.id, day)))
            .map((day) => ({ schedule, day })),
        );

        // A name can be used once a day, and a run added by hand may already have it.
        const sameName = await tx.run.findMany({
          where: {
            companyId,
            serviceDate: inPeriod,
            name: { in: schedules.map(({ name }) => name) },
          },
        });
        const isTaken = new Set(sameName.map((run) => keyOf(run.name, run.serviceDate)));
        const taken = planned.filter(({ schedule, day }) => isTaken.has(keyOf(schedule.name, day)));

        const days = await tx.runScheduleDay.createManyAndReturn({
          data: planned
            .filter((plan) => !taken.includes(plan))
            .map(({ schedule, day }) => ({ companyId, runScheduleId: schedule.id, day })),
          skipDuplicates: true,
        });
        const isNew = new Set(days.map((row) => keyOf(row.runScheduleId, row.day)));
        const runs = planned
          .filter(({ schedule, day }) => isNew.has(keyOf(schedule.id, day)))
          .map(({ schedule, day }) => ({
            companyId,
            runScheduleId: schedule.id,
            serviceDate: day,
            name: schedule.name,
            startTime: schedule.startTime,
            endTime: schedule.endTime,
            unitId: schedule.unitId,
            driverId: schedule.driverId,
            vehicleId: schedule.vehicleId,
            attendants: schedule.attendants,
            notes: schedule.notes,
            status: 'PLANNED',
          }));
        await tx.run.createMany({ data: runs });
        await this.record(tx, member, 'created_runs', runs.length, until);
        return {
          created: runs.length,
          skipped: taken.map(({ schedule, day }) => ({
            name: schedule.name,
            day: dayOf(day),
            reason: 'name_taken',
          })),
        };
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw conflict('plan_changed', 'A run with the same name was added at the same moment');
      }
      throw error;
    }
  }

  /** Cancels trips of one order that have not started. Their days are not created again. */
  cancelTrips(
    member: Member,
    orderId: string,
    input: CancelPlannedInput,
  ): Promise<CancelledPlanned> {
    const { companyId, userId, actorName } = member;
    const { from, until, note } = input;
    return member.run(async (tx) => {
      const order = await tx.standingOrder.findFirst({ where: { id: orderId, companyId } });
      if (order === null) {
        throw notFound();
      }
      const { lateCancelHours } = await tx.companySettings.findUniqueOrThrow({
        where: { companyId },
      });
      const where = {
        companyId,
        standingOrderId: orderId,
        serviceDate: { gte: new Date(from), ...(until !== null && { lte: new Date(until) }) },
        status: { in: [...PLANNED_STATUSES] },
      };
      // Steps of single trips wait until this is finished, and are seen here when they were faster.
      await tx.$queryRaw`
        SELECT id FROM "trip" WHERE "standing_order_id" = ${orderId}::uuid ORDER BY id FOR UPDATE`;
      const now = new Date();
      const trips = (await tx.trip.findMany({ where })).map((trip) => ({
        ...trip,
        to: cancelStatus(trip.pickupAt, lateCancelHours, now),
      }));
      for (const status of ['CANCELLED', 'LATE_CANCEL'] as const) {
        const ids = trips.filter(({ to }) => to === status).map(({ id }) => id);
        if (ids.length > 0) {
          await tx.trip.updateMany({ where: { companyId, id: { in: ids } }, data: { status } });
        }
      }
      await tx.tripEvent.createMany({
        data: trips.map(({ id, status, to }) => ({
          companyId,
          tripId: id,
          fromStatus: status,
          toStatus: to,
          actorId: userId,
          actorName,
          note,
        })),
      });
      if (trips.length > 0) {
        await this.audit.record(tx, member, {
          action: 'UPDATE',
          entityType: 'cancelled_trips',
          entityId: orderId,
          after: { count: trips.length, from, until },
          ...(note !== null && { reason: note }),
        });
      }
      return { cancelled: trips.length };
    });
  }

  private async period(tx: Transaction, companyId: string, until: string): Promise<Period> {
    const rules = await tx.companySettings.findUniqueOrThrow({ where: { companyId } });
    const now = new Date();
    const today = toLocal(now, rules.timezone).day;
    if (until < today) {
      throw invalid({ until: 'past_date' });
    }
    if (until > dayOf(addMinutes(new Date(today), MAX_DAYS_AHEAD * DAY_MINUTES))) {
      throw invalid({ until: 'too_far_ahead' });
    }
    return { rules, now, today };
  }

  private activeUntil(companyId: string, until: string, { today }: Period) {
    return {
      companyId,
      status: 'ACTIVE',
      validFrom: { lte: new Date(until) },
      OR: [{ validTo: null }, { validTo: { gte: new Date(today) } }],
    };
  }

  /** The trip of one day and, when the order has one, its way back. */
  private tripsOf(order: StandingOrder, serviceDate: string, rules: CompanyRules): NewTrip[] {
    const { companyId, returnTrip } = order;
    const there: TripInput = {
      memberId: order.memberId,
      serviceDate,
      willCall: false,
      pickupTime: order.pickupTime,
      windowMinutes: order.windowMinutes,
      appointmentTime: order.appointmentTime,
      pickupFacilityId: order.pickupFacilityId,
      pickupLabel: order.pickupLabel,
      pickupAddress: order.pickupAddress,
      dropoffFacilityId: order.dropoffFacilityId,
      dropoffLabel: order.dropoffLabel,
      dropoffAddress: order.dropoffAddress,
      stops: [],
      levelOfServiceId: order.levelOfServiceId,
      payerId: order.payerId,
      authorizationId: order.authorizationId,
      escorts: order.escorts,
      careAttendants: order.careAttendants,
      notes:
        order.notes === null ? null : decrypt(order.notes, `${companyId}:standingOrders:notes`),
    };
    const toTrip = (input: TripInput, outboundTripId: string | null): NewTrip => ({
      ...toTripData(companyId, input, rules).columns,
      id: randomUUID(),
      companyId,
      // Given when the trips are saved.
      number: 0,
      status: input.willCall ? 'WILL_CALL' : 'SCHEDULED',
      standingOrderId: order.id,
      outboundTripId,
    });

    const outbound = toTrip(there, null);
    return returnTrip === 'WILL_CALL' || returnTrip === 'TIMED'
      ? [outbound, toTrip(toReturnInput(there, returnTrip, order.returnTime), outbound.id)]
      : [outbound];
  }

  private async saveTrips(
    tx: Transaction,
    member: Member,
    trips: readonly NewTrip[],
  ): Promise<void> {
    const { companyId, userId, actorName } = member;
    if (trips.length === 0) {
      return;
    }
    // All numbers are taken at once, so trips added by hand meanwhile get the next ones.
    const { lastNumber } = await tx.tripCounter.upsert({
      where: { companyId },
      create: { companyId, lastNumber: trips.length },
      update: { lastNumber: { increment: trips.length } },
    });
    const first = lastNumber - trips.length + 1;
    await tx.trip.createMany({
      data: trips.map((trip, index) => ({ ...trip, number: first + index })),
    });
    await tx.tripEvent.createMany({
      data: trips.map(({ id, status }) => ({
        companyId,
        tripId: id,
        toStatus: status,
        actorId: userId,
        actorName,
      })),
    });
  }

  private async record(
    tx: Transaction,
    member: AuditActor,
    entityType: 'created_trips' | 'created_runs',
    count: number,
    until: string,
  ): Promise<void> {
    if (count > 0) {
      await this.audit.record(tx, member, {
        action: 'CREATE',
        entityType,
        entityId: 'list',
        after: { count, until },
      });
    }
  }
}
