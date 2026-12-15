import type {
  Board,
  ChangeRunInput,
  CorrectTripInput,
  NewTripInput,
  OpenedTrip,
  Trip,
  TripInput,
  TripPage,
  TripQuery,
  TripStep,
} from '@armoosa/contracts';
import { isReferenceViolation, type Prisma, type Transaction } from '@armoosa/database';
import {
  assignmentBlockers,
  authorizationProblem,
  can,
  canAssignTrip,
  cancelStatus,
  canEditTrip,
  correctedStatuses,
  isCancelled,
  isFinished,
  nextSteps,
  PLANNED_STATUSES,
  runWarnings,
  type RunWarning,
  type TripStatus,
} from '@armoosa/domain';
import { Injectable } from '@nestjs/common';
import { AuditService, changedValues, type AuditValues } from '../audit/audit.service.js';
import type { Member } from '../auth/access.js';
import { conflict, forbidden, invalid, notFound } from '../common/app-error.js';
import {
  plannedTimes,
  RUN_INCLUDE,
  toPlannedTrip,
  toReturnInput,
  toRunFacts,
  toTrip,
  toTripAudit,
  toTripData,
  toTripInput,
  TRIP_INCLUDE,
  type CompanyRules,
  type RunRow,
  type TripRow,
} from './trip-data.js';

const PAGE_SIZE = 50;
/** More than one dispatcher can handle in a day. Protects the server from a wrong date range. */
const BOARD_LIMIT = 1000;
const BY_TIME: Prisma.TripOrderByWithRelationInput[] = [{ pickupAt: 'asc' }, { number: 'asc' }];

const changedMeanwhile = () =>
  conflict('changed_meanwhile', 'Another person has just changed this trip');

/** Driver and vehicle of a run in one short text. */
const crewOf = ({ driver, vehicle }: RunRow) =>
  [
    driver === null ? '–' : `${driver.firstName} ${driver.lastName}`,
    vehicle === null ? '–' : `${vehicle.fleetNumber} ${vehicle.plate}`,
  ].join(', ');

@Injectable()
export class TripService {
  constructor(private readonly audit: AuditService) {}

  list(member: Member, { from, to, status, search, page }: TripQuery): Promise<TripPage> {
    const { companyId } = member;
    const words = search?.split(/\s+/).filter((word) => word !== '') ?? [];
    const where: Prisma.TripWhereInput = {
      companyId,
      ...(status !== undefined && { status }),
      serviceDate: {
        ...(from !== undefined && { gte: new Date(from) }),
        ...(to !== undefined && { lte: new Date(to) }),
      },
      AND: words.map((word) => {
        const match = { contains: word, mode: 'insensitive' } as const;
        return {
          OR: [
            { member: { firstName: match } },
            { member: { lastName: match } },
            { pickupAddress: match },
            { dropoffAddress: match },
            ...(/^\d{1,9}$/.test(word) ? [{ number: Number(word) }] : []),
          ],
        };
      }),
    };
    return member.run(async (tx) => {
      const total = await tx.trip.count({ where });
      const rows = await tx.trip.findMany({
        where,
        include: TRIP_INCLUDE,
        orderBy: [{ serviceDate: 'asc' }, ...BY_TIME],
        skip: (page - 1) * PAGE_SIZE,
        take: PAGE_SIZE,
      });
      return { items: rows.map(toTrip), total, pageSize: PAGE_SIZE };
    });
  }

  open(member: Member, id: string): Promise<OpenedTrip> {
    const { companyId } = member;
    return member.run(async (tx) => {
      const { timezone, allowFinishedTripCorrection } = await this.rules(tx, companyId);
      const row = await tx.trip.findFirst({
        where: { id, companyId },
        include: {
          ...TRIP_INCLUDE,
          pickupFacility: true,
          dropoffFacility: true,
          authorization: true,
          events: { orderBy: { id: 'asc' } },
        },
      });
      if (row === null) {
        throw notFound();
      }
      await this.audit.record(tx, member, { action: 'READ', entityType: 'trip', entityId: id });

      const { pickupFacility, dropoffFacility, authorization, levelOfService, payer } = row;
      const trip = toTrip(row);
      const names = [
        [row.memberId, trip.memberName],
        [levelOfService.id, levelOfService.name],
        [payer?.id, payer?.name],
        [pickupFacility?.id, pickupFacility?.name],
        [dropoffFacility?.id, dropoffFacility?.name],
        [authorization?.id, authorization?.number],
      ].filter((pair): pair is [string, string] => pair.every((part) => part !== undefined));
      return {
        trip,
        input: toTripInput(row, timezone),
        names: Object.fromEntries(names),
        canCorrect: allowFinishedTripCorrection && can(member, 'tripCorrections:edit'),
        events: row.events.map(({ id: eventId, createdAt, ...event }) => ({
          id: eventId,
          fromStatus: event.fromStatus,
          toStatus: event.toStatus,
          actorName: event.actorName,
          note: event.note,
          createdAt: createdAt.toISOString(),
        })),
      };
    });
  }

  /** Returns the trip and, when asked for, the way back. */
  create(member: Member, { returnTrip, returnTime, ...input }: NewTripInput): Promise<Trip[]> {
    return this.saving(() =>
      member.run(async (tx) => {
        const rules = await this.rules(tx, member.companyId);
        const outbound = await this.insert(tx, member, input, rules, null);
        if (returnTrip === 'NONE') {
          return [toTrip(outbound)];
        }
        const back = await this.insert(
          tx,
          member,
          toReturnInput(input, returnTrip, returnTime),
          rules,
          outbound.id,
        );
        return [toTrip(outbound), toTrip(back)];
      }),
    );
  }

  update(member: Member, id: string, input: TripInput): Promise<Trip> {
    const { companyId } = member;
    return this.saving(() =>
      member.run(async (tx) => {
        const rules = await this.rules(tx, companyId);
        const row = await this.lock(tx, companyId, id);
        if (!canEditTrip(row.status)) {
          throw conflict('trip_started', 'The trip has started, so its plan cannot be changed');
        }

        // A changed day or a lost pickup time takes the trip off its run.
        const sameDay = row.serviceDate.toISOString().startsWith(input.serviceDate);
        const keepsRun = row.runId !== null && sameDay && !input.willCall;
        const planned: TripStatus = input.willCall ? 'WILL_CALL' : 'SCHEDULED';
        const status: TripStatus = keepsRun ? 'ASSIGNED' : planned;

        const updated = await tx.trip.update({
          where: { id, companyId },
          data: {
            ...toTripData(companyId, input, rules),
            status,
            runId: keepsRun ? row.runId : null,
          },
          include: TRIP_INCLUDE,
        });
        if (keepsRun) {
          await this.checkAssignment(tx, updated, rules);
        }
        if (status !== row.status) {
          await this.addEvent(tx, member, id, row.status, status, null);
        }
        const changes = changedValues(
          toTripInput(row, rules.timezone),
          toTripInput(updated, rules.timezone),
        );
        if (changes !== null) {
          const hide = (values: AuditValues): AuditValues =>
            values.notes == null ? values : { ...values, notes: '[protected]' };
          await this.audit.record(tx, member, {
            action: 'UPDATE',
            entityType: 'trip',
            entityId: id,
            before: hide(changes.before),
            after: hide(changes.after),
          });
        }
        return toTrip(updated);
      }),
    );
  }

  step(member: Member, id: string, step: TripStep): Promise<Trip> {
    const { companyId } = member;
    return this.saving(() =>
      member.run(async (tx) => {
        const rules = await this.rules(tx, companyId);
        const row = await this.lock(tx, companyId, id);
        if (row.status !== step.from) {
          throw changedMeanwhile();
        }
        if (!nextSteps(row.status).includes(step.to)) {
          throw conflict('step_not_allowed', `${row.status} cannot become ${step.to}`);
        }

        const released = row.status === 'WILL_CALL' && step.to === 'SCHEDULED';
        const to =
          step.to === 'CANCELLED'
            ? cancelStatus(row.pickupAt, rules.lateCancelHours, new Date())
            : step.to;
        const updated = await tx.trip.update({
          where: { id, companyId },
          data: {
            status: to,
            ...(released &&
              plannedTimes(
                row.serviceDate.toISOString().slice(0, 10),
                step.pickupTime,
                row.windowMinutes,
                rules,
              )),
            ...(to === 'NO_SHOW' && { noShowReasonId: step.noShowReasonId }),
          },
          include: TRIP_INCLUDE,
        });
        await this.addEvent(tx, member, id, row.status, to, step.note);
        return toTrip(updated);
      }),
    );
  }

  /** Puts the trip on a run, or takes it off with `null`. */
  assign(member: Member, id: string, runId: string | null): Promise<Trip> {
    const { companyId } = member;
    return member.run(async (tx) => {
      const rules = await this.rules(tx, companyId);
      const row = await this.lock(tx, companyId, id);
      if (!canAssignTrip(row.status)) {
        throw conflict('trip_started', 'Only a planned trip can be moved');
      }
      if (row.runId === runId) {
        return toTrip(row);
      }

      const status = runId === null ? 'SCHEDULED' : 'ASSIGNED';
      const runs = await tx.run.findMany({
        where: { companyId, id: { in: [row.runId, runId].filter((value) => value !== null) } },
      });
      const next = runs.find((run) => run.id === runId);
      if (runId !== null && next === undefined) {
        throw notFound();
      }
      if (next !== undefined && next.serviceDate.getTime() !== row.serviceDate.getTime()) {
        throw conflict('other_day', 'The run is on another day');
      }

      const updated = await tx.trip.update({
        where: { id, companyId },
        data: { runId, status },
        include: TRIP_INCLUDE,
      });
      await this.checkAssignment(tx, updated, rules);
      const before = runs.find((run) => run.id === row.runId)?.name;
      await this.addEvent(
        tx,
        member,
        id,
        row.status,
        status,
        [before, next?.name].map((name) => name ?? '–').join(' → '),
      );
      return toTrip(updated);
    });
  }

  /** Changes how a finished trip ended. What was saved before stays in the history. */
  correct(member: Member, id: string, input: CorrectTripInput): Promise<Trip> {
    const { companyId } = member;
    const { from, to, reason, noShowReasonId } = input;
    return this.saving(() =>
      member.run(async (tx) => {
        const { allowFinishedTripCorrection } = await this.rules(tx, companyId);
        if (!allowFinishedTripCorrection) {
          throw forbidden('The company does not allow correcting finished trips');
        }
        const row = await this.lock(tx, companyId, id);
        if (row.status !== from) {
          throw changedMeanwhile();
        }
        if (!correctedStatuses(row.status).includes(to)) {
          throw conflict('step_not_allowed', `${row.status} cannot be corrected to ${to}`);
        }
        const updated = await tx.trip.update({
          where: { id, companyId },
          data: { status: to, noShowReasonId: to === 'NO_SHOW' ? noShowReasonId : null },
          include: TRIP_INCLUDE,
        });
        await this.addEvent(tx, member, id, from, to, reason);
        await this.audit.record(tx, member, {
          action: 'UPDATE',
          entityType: 'trip',
          entityId: id,
          before: { status: from },
          after: { status: to },
          reason,
        });
        return toTrip(updated);
      }),
    );
  }

  /** Gives a run another driver or vehicle. Its unfinished trips remember the change. */
  changeRun(member: Member, id: string, input: ChangeRunInput): Promise<void> {
    const { companyId } = member;
    const { reason, ...next } = input;
    return this.saving(() =>
      member.run(async (tx) => {
        await tx.$queryRaw`SELECT id FROM "run" WHERE id = ${id}::uuid FOR UPDATE`;
        const run = await tx.run.findFirst({ where: { id, companyId }, include: RUN_INCLUDE });
        if (run === null) {
          throw notFound();
        }
        if (run.status !== 'PLANNED' && run.status !== 'ACTIVE') {
          throw conflict('run_closed', 'The run is finished or cancelled');
        }
        const changes = changedValues({ driverId: run.driverId, vehicleId: run.vehicleId }, next);
        if (changes === null) {
          return;
        }
        const updated = await tx.run.update({
          where: { id, companyId },
          data: next,
          include: RUN_INCLUDE,
        });
        // Only a new choice is checked, so a vehicle can be changed while the driver is on leave.
        if ('driverId' in changes.after && updated.driver && updated.driver.status !== 'ACTIVE') {
          throw conflict('driver_not_active', 'The driver is not active');
        }
        if (
          'vehicleId' in changes.after &&
          updated.vehicle &&
          updated.vehicle.status !== 'ACTIVE'
        ) {
          throw conflict('vehicle_not_active', 'The vehicle is not active');
        }

        const open = await tx.trip.findMany({
          where: {
            companyId,
            runId: id,
            status: { in: [...PLANNED_STATUSES, 'EN_ROUTE', 'ARRIVED', 'ON_BOARD'] },
          },
        });
        await tx.tripEvent.createMany({
          data: open.map(({ id: tripId, status }) => ({
            companyId,
            tripId,
            // The same status twice: only the driver or vehicle has changed.
            fromStatus: status,
            toStatus: status,
            actorId: member.userId,
            actorName: member.actorName,
            note: `${crewOf(run)} → ${crewOf(updated)}. ${reason}`,
          })),
        });
        await this.audit.record(tx, member, {
          action: 'UPDATE',
          entityType: 'run',
          entityId: id,
          ...changes,
          reason,
        });
      }),
    );
  }

  /** Everything a dispatcher needs for one day. */
  board(member: Member, date: string): Promise<Board> {
    const { companyId } = member;
    const serviceDate = new Date(date);
    return member.run(async (tx) => {
      const rules = await this.rules(tx, companyId);
      const runs = await tx.run.findMany({
        where: { companyId, serviceDate },
        include: RUN_INCLUDE,
        orderBy: [{ startTime: 'asc' }, { name: 'asc' }],
        take: BOARD_LIMIT,
      });
      const trips = await tx.trip.findMany({
        where: { companyId, serviceDate },
        include: TRIP_INCLUDE,
        orderBy: BY_TIME,
        take: BOARD_LIMIT,
      });

      return {
        onTimeToleranceMinutes: rules.onTimeToleranceMinutes,
        unassigned: trips.filter(({ status }) => status === 'SCHEDULED').map(toTrip),
        willCalls: trips.filter(({ status }) => status === 'WILL_CALL').map(toTrip),
        runs: runs.map((run) => {
          const own = trips.filter(({ runId, status }) => runId === run.id && !isCancelled(status));
          return {
            id: run.id,
            name: run.name,
            status: run.status,
            startTime: run.startTime,
            endTime: run.endTime,
            unitNumber: run.unit?.number ?? null,
            driverId: run.driverId,
            driverName: run.driver && `${run.driver.firstName} ${run.driver.lastName}`,
            driverPhone: run.driver?.phone ?? null,
            vehicleId: run.vehicleId,
            vehicleName: run.vehicle && `${run.vehicle.fleetNumber} ${run.vehicle.plate}`,
            warnings: this.warnings(run, own, rules),
            trips: own.map(toTrip),
          };
        }),
      };
    });
  }

  private warnings(
    run: Prisma.RunGetPayload<{ include: typeof RUN_INCLUDE }>,
    trips: readonly TripRow[],
    { timezone }: CompanyRules,
  ): (RunWarning | 'closed_with_open_trips')[] {
    const planned = trips.map(toPlannedTrip).filter((trip) => trip !== null);
    const open = trips.some(({ status }) => !isFinished(status));
    const closed = run.status === 'FINISHED' || run.status === 'CANCELLED';
    return [
      ...(closed && open ? (['closed_with_open_trips'] as const) : []),
      ...runWarnings(toRunFacts(run, timezone), planned),
    ];
  }

  private async insert(
    tx: Transaction,
    member: Member,
    input: TripInput,
    rules: CompanyRules,
    outboundTripId: string | null,
  ): Promise<TripRow> {
    const { companyId } = member;
    const { lastNumber } = await tx.tripCounter.upsert({
      where: { companyId },
      create: { companyId, lastNumber: 1 },
      update: { lastNumber: { increment: 1 } },
    });
    const status = input.willCall ? 'WILL_CALL' : 'SCHEDULED';
    const row = await tx.trip.create({
      data: {
        ...toTripData(companyId, input, rules),
        companyId,
        number: lastNumber,
        status,
        outboundTripId,
      },
      include: TRIP_INCLUDE,
    });
    await this.addEvent(tx, member, row.id, null, status, null);
    await this.audit.record(tx, member, {
      action: 'CREATE',
      entityType: 'trip',
      entityId: row.id,
      after: toTripAudit(toTripInput(row, rules.timezone)),
    });
    return row;
  }

  /** Refuses a trip that does not belong on its run. Throwing undoes the whole change. */
  private async checkAssignment(tx: Transaction, row: TripRow, rules: CompanyRules): Promise<void> {
    const { companyId, runId, authorizationId } = row;
    if (runId === null) {
      return;
    }
    const run = await tx.run.findFirstOrThrow({
      where: { id: runId, companyId },
      include: RUN_INCLUDE,
    });
    const planned = toPlannedTrip(row);
    const blocker =
      planned === null
        ? undefined
        : assignmentBlockers(planned, toRunFacts(run, rules.timezone))[0];
    if (blocker !== undefined) {
      throw conflict(blocker, `The trip cannot be on this run: ${blocker}`);
    }

    if (authorizationId !== null) {
      // Two dispatchers cannot use up the last authorized trip at the same time.
      await tx.$queryRaw`
        SELECT id FROM "authorization" WHERE id = ${authorizationId}::uuid FOR UPDATE`;
    }
    const authorization =
      authorizationId === null
        ? null
        : await tx.authorization.findFirstOrThrow({ where: { id: authorizationId, companyId } });
    const problem = authorizationProblem(
      {
        serviceDate: row.serviceDate.toISOString().slice(0, 10),
        memberId: row.memberId,
        payerId: row.payerId,
      },
      row.payer,
      authorization && {
        memberId: authorization.memberId,
        payerId: authorization.payerId,
        validFrom: authorization.validFrom.toISOString().slice(0, 10),
        validTo: authorization.validTo.toISOString().slice(0, 10),
        tripsAuthorized: authorization.tripsAuthorized,
        tripsUsed: await tx.trip.count({
          where: {
            companyId,
            authorizationId: authorization.id,
            id: { not: row.id },
            // A planned trip without a run does not use the authorization yet.
            status: { in: ['ASSIGNED', 'EN_ROUTE', 'ARRIVED', 'ON_BOARD', 'COMPLETED'] },
          },
        }),
      },
    );
    if (problem !== null) {
      throw conflict(problem, `The authorization does not allow this trip: ${problem}`);
    }
  }

  /** Other changes of the same trip wait until this one is finished. */
  private async lock(tx: Transaction, companyId: string, id: string): Promise<TripRow> {
    await tx.$queryRaw`SELECT id FROM "trip" WHERE id = ${id}::uuid FOR UPDATE`;
    const row = await tx.trip.findFirst({ where: { id, companyId }, include: TRIP_INCLUDE });
    if (row === null) {
      throw notFound();
    }
    return row;
  }

  private async addEvent(
    tx: Transaction,
    member: Member,
    tripId: string,
    fromStatus: TripStatus | null,
    toStatus: TripStatus,
    note: string | null,
  ): Promise<void> {
    await tx.tripEvent.create({
      data: {
        companyId: member.companyId,
        tripId,
        fromStatus,
        toStatus,
        actorId: member.userId,
        actorName: member.actorName,
        note,
      },
    });
  }

  private rules(tx: Transaction, companyId: string) {
    return tx.companySettings.findUniqueOrThrow({ where: { companyId } });
  }

  private async saving<T>(save: () => Promise<T>): Promise<T> {
    try {
      return await save();
    } catch (error) {
      if (isReferenceViolation(error)) {
        throw invalid({ '': 'unknown_reference' });
      }
      throw error;
    }
  }
}
