import type {
  Board,
  ChangeRunInput,
  CorrectDetailsInput,
  CorrectTripInput,
  NewTripInput,
  OpenedTrip,
  OutsideTripInput,
  Trip,
  TripInput,
  TripPage,
  TripQuery,
  TripStep,
} from '@armoosa/contracts';
import { isReferenceViolation, together, type Prisma, type Transaction } from '@armoosa/database';
import {
  addMinutes,
  assignmentBlockers,
  authorizationProblem,
  bySeverity,
  AUTHORIZED_STATUSES,
  can,
  canAssignTrip,
  cancelStatus,
  canEditTrip,
  correctedStatuses,
  isCancelled,
  isFinished,
  keepsCrew,
  nextSteps,
  PLANNED_STATUSES,
  realTimeProblems,
  runWarnings,
  toLocal,
  toLocalText,
  toMoment,
  type AuthorizationProblem,
  type RealTimes,
  type RunWarning,
  type Signer,
  type TripStatus,
} from '@armoosa/domain';
import { Injectable } from '@nestjs/common';
import { AuditService, changedValues } from '../audit/audit.service.js';
import type { Member } from '../auth/access.js';
import { conflict, forbidden, invalid, notFound } from '../common/app-error.js';
import { refuseBilled } from '../common/billed-trips.js';
import { decrypt } from '../common/encryption.js';
import { hasToBeRead, planVersion, tripsLeft } from '../driver/plan-version.js';
import { toProblem } from '../problems/problem.service.js';
import { lastPositions, minutesSince, toPosition } from './last-positions.js';
import {
  crewOf,
  DONE_INCLUDE,
  doneChange,
  hideNotes,
  isoOf,
  momentOf,
  personName,
  plannedTimes,
  RUN_INCLUDE,
  searchFilter,
  signaturePlace,
  toDetailsData,
  toDoneValues,
  toPlannedTrip,
  toReturnInput,
  toRunFacts,
  toTrip,
  toTripData,
  toTripInput,
  toTripValues,
  TRIP_INCLUDE,
  vehicleName,
  type CompanyRules,
  type TripRow,
} from './trip-data.js';

const PAGE_SIZE = 50;
/** More than one dispatcher can handle in a day. Protects the server from a wrong date range. */
const BOARD_LIMIT = 1000;
const BY_TIME: Prisma.TripOrderByWithRelationInput[] = [{ pickupAt: 'asc' }, { number: 'asc' }];

const changedMeanwhile = () =>
  conflict('changed_meanwhile', 'Another person has just changed this trip');

/** The people and the vehicle that a finished trip keeps. */
export const crewOfRun = ({ run }: TripRow) =>
  run === null ? {} : { driverId: run.driverId, vehicleId: run.vehicleId };

@Injectable()
export class TripService {
  constructor(private readonly audit: AuditService) {}

  list(member: Member, { from, to, status, search, page }: TripQuery): Promise<TripPage> {
    const { companyId } = member;
    const where: Prisma.TripWhereInput = {
      companyId,
      ...(status !== undefined && { status }),
      serviceDate: {
        ...(from !== undefined && { gte: new Date(from) }),
        ...(to !== undefined && { lte: new Date(to) }),
      },
      AND: searchFilter(search),
    };
    return member.run(async (tx) => {
      const [total, rows] = await together(
        () => tx.trip.count({ where }),
        () =>
          tx.trip.findMany({
            where,
            include: TRIP_INCLUDE,
            orderBy: [{ serviceDate: 'asc' }, ...BY_TIME],
            skip: (page - 1) * PAGE_SIZE,
            take: PAGE_SIZE,
          }),
      );
      return { items: rows.map(toTrip), total, pageSize: PAGE_SIZE };
    });
  }

  open(member: Member, id: string): Promise<OpenedTrip> {
    const { companyId } = member;
    return member.run(async (tx) => {
      const [{ timezone, allowFinishedTripCorrection }, row] = await together(
        () => this.rules(tx, companyId),
        () =>
          tx.trip.findFirst({
            where: { id, companyId },
            include: {
              ...TRIP_INCLUDE,
              pickupFacility: true,
              dropoffFacility: true,
              authorization: true,
              driver: true,
              vehicle: true,
              noShowReason: true,
              run: { include: { driver: { include: { dispatchers: true } } } },
              stops: { orderBy: { position: 'asc' }, include: { facility: true } },
              events: { orderBy: { id: 'asc' } },
              signatures: { orderBy: { id: 'asc' } },
            },
          }),
      );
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
        [row.driver?.id, row.driver && personName(row.driver)],
        [row.vehicle?.id, row.vehicle && vehicleName(row.vehicle)],
        [row.noShowReason?.id, row.noShowReason?.label],
        ...row.stops.map(({ facility }) => [facility?.id, facility?.name]),
      ].filter((pair): pair is [string, string] => pair.every((part) => part != null));
      return {
        trip,
        version: row.updatedAt.toISOString(),
        input: toTripInput(row, timezone),
        names: Object.fromEntries(names),
        needsAuthorization: payer?.requiresAuthorization ?? false,
        done: {
          driverId: row.driverId,
          driverName: row.driver && personName(row.driver),
          vehicleId: row.vehicleId,
          vehicleName: row.vehicle && vehicleName(row.vehicle),
          pickedUpAt: isoOf(row.pickedUpAt),
          droppedOffAt: isoOf(row.droppedOffAt),
          noShowReasonId: row.noShowReasonId,
          noShowReason: row.noShowReason?.label ?? null,
        },
        driverDispatcherIds: row.run?.driver?.dispatchers.map(({ userId }) => userId) ?? [],
        canCorrect: allowFinishedTripCorrection && can(member, 'tripCorrections:edit'),
        signatures: row.signatures.map(({ signer, name, drawing, signedAt }) => ({
          signer: signer as Signer,
          name,
          drawing: decrypt(drawing, signaturePlace(companyId)),
          signedAt: signedAt.toISOString(),
        })),
        events: row.events.map(({ id: eventId, latitude, longitude, ...event }) => ({
          id: eventId,
          fromStatus: event.fromStatus,
          toStatus: event.toStatus,
          actorName: event.actorName,
          note: event.note,
          at: momentOf(event).toISOString(),
          location: latitude === null || longitude === null ? null : { latitude, longitude },
        })),
      };
    });
  }

  /** Returns the trip and, when asked for, the way back. */
  create(member: Member, { returnTrip, returnTime, ...input }: NewTripInput): Promise<Trip[]> {
    return this.saving(() =>
      member.run(async (tx) => {
        const rules = await this.rules(tx, member.companyId);
        const outbound = await this.insert(tx, member, input, rules);
        if (returnTrip === 'NONE') {
          return [toTrip(outbound)];
        }
        const back = await this.insert(
          tx,
          member,
          toReturnInput(input, returnTrip, returnTime),
          rules,
          { outboundTripId: outbound.id },
        );
        return [toTrip(outbound), toTrip(back)];
      }),
    );
  }

  /** Writes down a ride that was done outside the system. */
  createOutside(member: Member, input: OutsideTripInput): Promise<Trip> {
    const { dropoffTime, driverId, vehicleId, ...plan } = input;
    return this.saving(() =>
      member.run(async (tx) => {
        const rules = await this.rules(tx, member.companyId);
        const at = (time: string) => toMoment(plan.serviceDate, time, rules.timezone);
        const droppedOffAt = at(dropoffTime);
        if (droppedOffAt > new Date()) {
          throw invalid({ dropoffTime: 'future_time' });
        }
        const row = await this.insert(
          tx,
          member,
          { ...plan, willCall: false, windowMinutes: null },
          rules,
          {
            status: 'COMPLETED',
            isOutside: true,
            driverId,
            vehicleId,
            pickedUpAt: at(plan.pickupTime),
            droppedOffAt,
          },
        );
        // A ride without a needed authorization still happened, so only a wrong one is refused.
        if (row.authorizationId !== null) {
          await this.checkAuthorization(tx, row);
        }
        return toTrip(row);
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

        const { columns, stops } = toTripData(companyId, input, rules);
        const updated = await tx.trip.update({
          where: { id, companyId },
          data: {
            ...columns,
            stops: { deleteMany: {}, create: stops },
            status,
            runId: keepsRun ? row.runId : null,
          },
          include: TRIP_INCLUDE,
        });
        if (keepsRun) {
          await this.checkAssignment(tx, updated, rules);
        } else if (row.runId !== null) {
          await tripsLeft(tx, companyId, row.runId);
        }
        if (status !== row.status) {
          await this.addEvent(tx, member, id, row.status, status, null);
        }
        const changes = changedValues(
          toTripValues(toTripInput(row, rules.timezone)),
          toTripValues(toTripInput(updated, rules.timezone)),
        );
        if (changes !== null) {
          await this.audit.record(tx, member, {
            action: 'UPDATE',
            entityType: 'trip',
            entityId: id,
            before: hideNotes(changes.before),
            after: hideNotes(changes.after),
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
            ...(to === 'ON_BOARD' && { pickedUpAt: new Date() }),
            ...(to === 'COMPLETED' && { droppedOffAt: new Date() }),
            ...((to === 'COMPLETED' || to === 'NO_SHOW') && crewOfRun(row)),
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
      if (row.runId !== null) {
        await tripsLeft(tx, companyId, row.runId);
      }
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
        await this.correctionRules(tx, companyId);
        const row = await this.lock(tx, companyId, id);
        if (row.status !== from) {
          throw changedMeanwhile();
        }
        if (!correctedStatuses(row.status).includes(to)) {
          throw conflict('step_not_allowed', `${row.status} cannot be corrected to ${to}`);
        }
        const updated = await tx.trip.update({
          where: { id, companyId },
          data: {
            status: to,
            noShowReasonId: to === 'NO_SHOW' ? noShowReasonId : null,
            // Who did it is known already, unless the trip was cancelled before.
            ...(isCancelled(from) && row.driverId === null && crewOfRun(row)),
          },
          include: TRIP_INCLUDE,
        });
        await this.askForNewCharge(tx, companyId, id);
        await this.addEvent(tx, member, id, from, to, reason);
        await this.audit.record(tx, member, {
          action: 'UPDATE',
          entityType: 'trip',
          entityId: id,
          before: { status: from },
          after: { status: to },
          reason,
        });
        return { ...toTrip(updated), isCorrected: true };
      }),
    );
  }

  /** Changes the times, the crew or other details of a finished trip. Its plan stays. */
  correctDetails(member: Member, id: string, input: CorrectDetailsInput): Promise<Trip> {
    const { companyId } = member;
    const {
      version,
      reason,
      pickedUpAt,
      droppedOffAt,
      driverId,
      vehicleId,
      noShowReasonId,
      ...details
    } = input;
    return this.saving(() =>
      member.run(async (tx) => {
        const rules = await this.correctionRules(tx, companyId);
        const { timezone } = rules;
        const { status, updatedAt } = await this.lock(tx, companyId, id);
        if (!isFinished(status)) {
          throw conflict('step_not_allowed', 'Only a finished trip can be corrected');
        }
        if (updatedAt.toISOString() !== version) {
          throw changedMeanwhile();
        }
        if (status === 'NO_SHOW' && noShowReasonId === null) {
          throw invalid({ noShowReasonId: 'invalid_type' });
        }
        const row = await tx.trip.findFirstOrThrow({
          where: { id, companyId },
          include: DONE_INCLUDE,
        });

        const times =
          status === 'COMPLETED' ? this.realTimes(row, { pickedUpAt, droppedOffAt }, timezone) : {};
        const { columns, stops } = toDetailsData(companyId, details);
        const updated = await tx.trip.update({
          where: { id, companyId },
          data: {
            ...columns,
            stops: { deleteMany: {}, create: stops },
            ...times,
            // The plan of a trip done outside is its real pickup.
            ...(row.isOutside &&
              times.pickedUpAt && {
                pickupAt: times.pickedUpAt,
                pickupUntil: addMinutes(
                  times.pickedUpAt,
                  row.windowMinutes ?? rules.pickupWindowMinutes,
                ),
              }),
            ...(keepsCrew(status) && { driverId, vehicleId }),
            ...(status === 'NO_SHOW' && { noShowReasonId }),
          },
          include: DONE_INCLUDE,
        });
        if (
          updated.authorizationId !== null &&
          (updated.authorizationId !== row.authorizationId || updated.payerId !== row.payerId)
        ) {
          const problem = await this.authorizationProblemOf(tx, updated);
          // A trip that was not completed does not use up an authorization.
          if (problem !== 'authorization_used_up' || status === 'COMPLETED') {
            this.refuse(problem);
          }
        }

        const valuesOf = (trip: typeof row) => ({
          ...toTripValues(toTripInput(trip, timezone)),
          ...toDoneValues(trip, timezone),
        });
        const changes = changedValues(valuesOf(row), valuesOf(updated));
        if (changes === null) {
          return toTrip(updated);
        }
        const note = [doneChange(row, updated, timezone), reason].filter((part) => part !== null);
        // The same status twice: only the details have changed.
        await this.askForNewCharge(tx, companyId, id);
        await this.addEvent(tx, member, id, status, status, note.join('. '));
        await this.audit.record(tx, member, {
          action: 'UPDATE',
          entityType: 'trip',
          entityId: id,
          before: hideNotes(changes.before),
          after: hideNotes(changes.after),
          reason,
        });
        return { ...toTrip(updated), isCorrected: true };
      }),
    );
  }

  /** The corrected times as moments. A time that stays keeps its seconds. */
  private realTimes(
    row: TripRow,
    corrected: RealTimes,
    timezone: string,
  ): { pickedUpAt?: Date; droppedOffAt?: Date } {
    const textOf = (moment: Date | null) => moment && toLocalText(moment, timezone);
    const saved = { pickedUpAt: textOf(row.pickedUpAt), droppedOffAt: textOf(row.droppedOffAt) };
    const problems = realTimeProblems(
      row.serviceDate.toISOString().slice(0, 10),
      saved,
      corrected,
      toLocalText(new Date(), timezone),
    );
    if (Object.keys(problems).length > 0) {
      throw invalid(problems);
    }
    const changed = (name: keyof RealTimes) => {
      const text = corrected[name];
      return text === null || text === saved[name]
        ? {}
        : { [name]: toMoment(text.slice(0, 10), text.slice(11), timezone) };
    };
    return { ...changed('pickedUpAt'), ...changed('droppedOffAt') };
  }

  /** A correction can change the price, but only a person saves a new one. */
  private async askForNewCharge(tx: Transaction, companyId: string, tripId: string): Promise<void> {
    await refuseBilled(tx, companyId, tripId);
    await tx.tripCharge.updateMany({ where: { companyId, tripId }, data: { isOutdated: true } });
    // Somebody approved the trip as it was before.
    await tx.noShowApproval.updateMany({
      where: { companyId, tripId, status: { in: ['ASKED', 'APPROVED'] } },
      data: { status: 'EXPIRED' },
    });
  }

  private async correctionRules(tx: Transaction, companyId: string) {
    const rules = await this.rules(tx, companyId);
    if (!rules.allowFinishedTripCorrection) {
      throw forbidden('The company does not allow correcting finished trips');
    }
    return rules;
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
      const [rules, runs, trips, readings, logins] = await together(
        () => this.rules(tx, companyId),
        () =>
          tx.run.findMany({
            where: { companyId, serviceDate },
            include: {
              ...RUN_INCLUDE,
              driver: { include: { dispatchers: true } },
              incidents: { where: { status: 'OPEN' }, orderBy: { id: 'asc' } },
              shifts: { where: { endedAt: null } },
            },
            orderBy: [{ startTime: 'asc' }, { name: 'asc' }],
            take: BOARD_LIMIT,
          }),
        () =>
          tx.trip.findMany({
            where: { companyId, serviceDate },
            include: TRIP_INCLUDE,
            orderBy: BY_TIME,
            take: BOARD_LIMIT,
          }),
        () => tx.runReading.findMany({ where: { companyId, run: { serviceDate } } }),
        () =>
          tx.membership.findMany({
            where: { companyId, driverId: { not: null } },
            select: { driverId: true },
          }),
      );
      const shiftOf = (run: (typeof runs)[number]) =>
        run.shifts.find(({ driverId }) => driverId === run.driverId);
      const withLogin = new Set(logins.map(({ driverId }) => driverId));
      const today = toLocal(new Date(), rules.timezone).day;
      const unreadOf = (run: (typeof runs)[number], own: readonly TripRow[]) => {
        if (!hasToBeRead(run, today) || !withLogin.has(run.driverId)) {
          return null;
        }
        const reading = readings.find(
          ({ runId, driverId }) => runId === run.id && driverId === run.driverId,
        );
        return reading?.planVersion === planVersion(run, own)
          ? null
          : { readAt: isoOf(reading?.readAt ?? null) };
      };
      const positions = await lastPositions(
        tx,
        companyId,
        runs.map((run) => shiftOf(run)?.id).filter((id) => id !== undefined),
      );
      const now = Date.now();

      return {
        onTimeToleranceMinutes: rules.onTimeToleranceMinutes,
        unassigned: trips.filter(({ status }) => status === 'SCHEDULED').map(toTrip),
        willCalls: trips.filter(({ status }) => status === 'WILL_CALL').map(toTrip),
        runs: runs.map((run) => {
          const own = trips.filter(({ runId, status }) => runId === run.id && !isCancelled(status));
          const shift = shiftOf(run);
          return {
            id: run.id,
            name: run.name,
            status: run.status,
            startTime: run.startTime,
            endTime: run.endTime,
            unitNumber: run.unit?.number ?? null,
            driverId: run.driverId,
            driverName: run.driver && personName(run.driver),
            driverPhone: run.driver?.phone ?? null,
            dispatcherIds: run.driver?.dispatchers.map(({ userId }) => userId) ?? [],
            vehicleId: run.vehicleId,
            vehicleName: run.vehicle && vehicleName(run.vehicle),
            warnings: this.warnings(run, own, rules),
            problems: run.incidents.map(toProblem).sort(bySeverity),
            trips: own.map(toTrip),
            unread: unreadOf(run, own),
            shift: shift
              ? {
                  startedMinutesAgo: minutesSince(shift.startedAt, now),
                  position: toPosition(positions.get(shift.id), now),
                }
              : null,
          };
        }),
      };
    });
  }

  private warnings(
    run: Prisma.RunGetPayload<{ include: typeof RUN_INCLUDE }>,
    trips: readonly TripRow[],
    rules: CompanyRules,
  ): (RunWarning | 'closed_with_open_trips')[] {
    const planned = trips.map((trip) => toPlannedTrip(trip, rules)).filter((trip) => trip !== null);
    const open = trips.some(({ status }) => !isFinished(status));
    const closed = run.status === 'FINISHED' || run.status === 'CANCELLED';
    return [
      ...(closed && open ? (['closed_with_open_trips'] as const) : []),
      ...runWarnings(toRunFacts(run, rules.timezone), planned),
    ];
  }

  private async insert(
    tx: Transaction,
    member: Member,
    input: TripInput,
    rules: CompanyRules,
    more: Partial<Prisma.TripUncheckedCreateInput> & { status?: TripStatus } = {},
  ): Promise<TripRow> {
    const { companyId } = member;
    const { lastNumber } = await tx.tripCounter.upsert({
      where: { companyId },
      create: { companyId, lastNumber: 1 },
      update: { lastNumber: { increment: 1 } },
    });
    const status = more.status ?? (input.willCall ? 'WILL_CALL' : 'SCHEDULED');
    const { columns, stops } = toTripData(companyId, input, rules);
    const row = await tx.trip.create({
      data: {
        ...columns,
        stops: { create: stops },
        companyId,
        number: lastNumber,
        ...more,
        status,
      },
      include: TRIP_INCLUDE,
    });
    await this.addEvent(tx, member, row.id, null, status, null);
    await this.audit.record(tx, member, {
      action: 'CREATE',
      entityType: 'trip',
      entityId: row.id,
      after: {
        ...hideNotes(toTripValues(toTripInput(row, rules.timezone))),
        ...(row.isOutside && {
          isOutside: true,
          driverId: row.driverId,
          vehicleId: row.vehicleId,
          dropoffTime: row.droppedOffAt && toLocal(row.droppedOffAt, rules.timezone).time,
        }),
      },
    });
    return row;
  }

  /** Refuses a trip that does not belong on its run. Throwing undoes the whole change. */
  private async checkAssignment(tx: Transaction, row: TripRow, rules: CompanyRules): Promise<void> {
    const { companyId, runId } = row;
    if (runId === null) {
      return;
    }
    const run = await tx.run.findFirstOrThrow({
      where: { id: runId, companyId },
      include: RUN_INCLUDE,
    });
    const planned = toPlannedTrip(row, rules);
    const blocker =
      planned === null
        ? undefined
        : assignmentBlockers(planned, toRunFacts(run, rules.timezone))[0];
    if (blocker !== undefined) {
      throw conflict(blocker, `The trip cannot be on this run: ${blocker}`);
    }
    await this.checkAuthorization(tx, row);
  }

  /** Refuses a trip that its authorization does not cover. */
  private async checkAuthorization(tx: Transaction, row: TripRow): Promise<void> {
    this.refuse(await this.authorizationProblemOf(tx, row));
  }

  private refuse(problem: AuthorizationProblem | null): void {
    if (problem !== null) {
      throw conflict(problem, `The authorization does not allow this trip: ${problem}`);
    }
  }

  private async authorizationProblemOf(
    tx: Transaction,
    row: TripRow,
  ): Promise<AuthorizationProblem | null> {
    const { companyId, authorizationId } = row;
    if (authorizationId !== null) {
      // Two dispatchers cannot use up the last authorized trip at the same time.
      await tx.$queryRaw`
        SELECT id FROM "authorization" WHERE id = ${authorizationId}::uuid FOR UPDATE`;
    }
    const authorization =
      authorizationId === null
        ? null
        : await tx.authorization.findFirstOrThrow({ where: { id: authorizationId, companyId } });
    return authorizationProblem(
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
            status: { in: [...AUTHORIZED_STATUSES] },
          },
        }),
      },
    );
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
