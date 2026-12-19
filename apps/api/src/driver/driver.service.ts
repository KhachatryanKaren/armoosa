import type {
  DriverRun,
  DriverStepInput,
  DriverTrip,
  DriverWork,
  InspectVehicleInput,
  ReadRunInput,
  SavePositionsInput,
  FinishShiftInput,
  ShiftStepInput,
} from '@armoosa/contracts';
import {
  isReferenceViolation,
  isUniqueViolation,
  together,
  type Prisma,
  type Transaction,
} from '@armoosa/database';
import {
  driverSteps,
  INSPECTION_PHASES,
  isDuringShift,
  OPEN_DRIVER_STATUSES,
  PROBLEM_SEVERITY,
  startProblem,
  toLocal,
  type InspectionForm,
} from '@armoosa/domain';
import { Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import type { Member } from '../auth/access.js';
import { conflict, invalid, notFound } from '../common/app-error.js';
import { encrypt } from '../common/encryption.js';
import {
  hideUnsignedReason,
  isoOf,
  momentOf,
  notesOf,
  personName,
  signaturePlace,
  vehicleName,
} from '../trips/trip-data.js';
import { checkedPhases, formsOf, startCheckOf, vehicleToCheck } from '../inspections/run-checks.js';
import { unreadInChats } from '../chats/chat.service.js';
import { unreadByDriver } from '../messages/message.service.js';
import { planVersion } from './plan-version.js';

const DAY_MS = 24 * 60 * 60 * 1000;
/** Today and the next days, so a driver can see the plan before the shift. */
const DAYS_AHEAD = 6;

const placeOf = (label: string | null, address: string) => ({ label, address });
const dayOf = (date: Date) => date.toISOString().slice(0, 10);
const ago = (seconds: number) => new Date(Date.now() - seconds * 1000);

const workInclude = (driverId: string) =>
  ({
    vehicle: true,
    garage: true,
    shifts: { where: { driverId } },
    inspections: { where: { driverId } },
    readings: { where: { driverId } },
    trips: {
      include: {
        member: true,
        levelOfService: true,
        stops: { orderBy: { position: 'asc' } },
        events: { where: { toStatus: 'ARRIVED' }, orderBy: { id: 'desc' } },
      },
      orderBy: [{ pickupAt: 'asc' }, { number: 'asc' }],
    },
  }) as const satisfies Prisma.RunInclude;
type WorkRow = Prisma.RunGetPayload<{ include: ReturnType<typeof workInclude> }>;

@Injectable()
export class DriverService {
  constructor(private readonly audit: AuditService) {}

  /** The runs of the driver: an open shift, today and the next days. */
  work(member: Member, driverId: string): Promise<DriverWork> {
    const { companyId } = member;
    return member.run(async (tx) => {
      const { timezone, noShowWaitMinutes, tripOdometer } = await this.settings(tx, companyId);
      const today = toLocal(new Date(), timezone).day;
      const [forms, fromOffice, inChats, noShowReasons, runs] = await together(
        () => formsOf(tx, companyId),
        () => unreadByDriver(tx, companyId, driverId),
        () => unreadInChats(tx, member),
        () =>
          tx.noShowReason.findMany({
            where: { companyId, status: 'ACTIVE' },
            select: { id: true, label: true },
            orderBy: { sortOrder: 'asc' },
          }),
        () =>
          tx.run.findMany({
            where: {
              companyId,
              driverId,
              OR: [
                {
                  status: { not: 'CANCELLED' },
                  serviceDate: {
                    gte: new Date(today),
                    lte: new Date(Date.parse(today) + DAYS_AHEAD * DAY_MS),
                  },
                },
                // A night shift that started yesterday.
                { shifts: { some: { driverId, endedAt: null } } },
              ],
            },
            include: workInclude(driverId),
            orderBy: [{ serviceDate: 'asc' }, { startTime: 'asc' }],
          }),
      );
      return {
        today,
        timezone,
        noShowWaitMinutes,
        asksOdometer: tripOdometer,
        noShowReasons,
        runs: runs.map((run) => toDriverRun(run, forms.BEFORE)),
        forms: INSPECTION_PHASES.map((phase) => forms[phase])
          .filter(({ isActive }) => isActive)
          .map(({ phase, items, questions }) => ({
            phase,
            items: [...items],
            questions: [...questions],
          })),
        unreadMessages: inChats.reduce((sum, { count }) => sum + count, fromOffice),
      };
    });
  }

  /** The office sees on the board whether the driver knows the last changes. */
  readRun(
    { companyId, run }: Member,
    driverId: string,
    runId: string,
    { version }: ReadRunInput,
  ): Promise<void> {
    return run(async (tx) => {
      if ((await tx.run.count({ where: { id: runId, companyId, driverId } })) === 0) {
        throw notFound();
      }
      const reading = { planVersion: version, readAt: new Date() };
      await tx.runReading.upsert({
        where: { companyId_runId_driverId: { companyId, runId, driverId } },
        create: { companyId, runId, driverId, ...reading },
        update: reading,
      });
    });
  }

  /** Doing it again changes nothing, because the app repeats what got no answer. */
  startShift(
    member: Member,
    driverId: string,
    runId: string,
    input: ShiftStepInput,
  ): Promise<void> {
    const { companyId } = member;
    const startedAt = ago(input.secondsAgo);
    return this.saving(() =>
      member.run(async (tx) => {
        const run = await this.lockRun(tx, companyId, driverId, runId);
        if (run.shifts.length > 0) {
          return;
        }
        const vehicleId = await this.vehicleToStart(tx, run, startedAt);
        const forms = await formsOf(tx, companyId);
        const problem = startProblem(startCheckOf(run, forms.BEFORE));
        if (problem !== null) {
          throw conflict(problem, 'The vehicle has to be checked and safe first');
        }
        // Shifts of runs that the office finished, cancelled or gave to another driver.
        await tx.driverShift.updateMany({
          where: {
            companyId,
            driverId,
            endedAt: null,
            run: {
              OR: [
                { driverId: null },
                { driverId: { not: driverId } },
                { status: { in: ['FINISHED', 'CANCELLED'] } },
              ],
            },
          },
          data: { endedAt: new Date() },
        });
        const shift = await tx.driverShift.create({
          data: {
            companyId,
            driverId,
            runId,
            vehicleId,
            startedAt,
            startOdometer: input.odometer,
          },
        });
        await tx.run.update({ where: { id: runId, companyId }, data: { status: 'ACTIVE' } });
        await this.audit.record(tx, member, {
          action: 'CREATE',
          entityType: 'driver_shift',
          entityId: shift.id,
          after: { runId, vehicleId, startOdometer: input.odometer },
        });
      }),
    );
  }

  finishShift(
    member: Member,
    driverId: string,
    runId: string,
    input: FinishShiftInput,
  ): Promise<void> {
    const { companyId } = member;
    const { odometer, signature } = input;
    return member.run(async (tx) => {
      const run = await this.lockRun(tx, companyId, driverId, runId);
      const [shift] = run.shifts;
      if (shift === undefined) {
        throw conflict('shift_not_started', 'Start the shift first');
      }
      if (shift.endedAt !== null) {
        return;
      }
      const open = await tx.trip.count({
        where: { companyId, runId, status: { in: [...OPEN_DRIVER_STATUSES] } },
      });
      if (open > 0) {
        throw conflict('trips_open', 'Some trips of the run are not finished');
      }
      // After a change of the vehicle the two readings are from different vehicles.
      const isSameVehicle = run.vehicleId === shift.vehicleId;
      if (
        isSameVehicle &&
        odometer !== null &&
        shift.startOdometer !== null &&
        odometer < shift.startOdometer
      ) {
        throw invalid({ odometer: 'odometer_too_low' });
      }
      const asked = ago(input.secondsAgo);
      const endedAt = asked < shift.startedAt ? shift.startedAt : asked;
      await tx.driverShift.update({
        where: { id: shift.id, companyId },
        data: {
          endedAt,
          endOdometer: odometer,
          signature: signature && encrypt(signature, signaturePlace(companyId)),
        },
      });
      await tx.run.update({ where: { id: runId, companyId }, data: { status: 'FINISHED' } });
      await this.audit.record(tx, member, {
        action: 'UPDATE',
        entityType: 'driver_shift',
        entityId: shift.id,
        after: { runId, endOdometer: odometer, isSigned: signature !== null },
      });
    });
  }

  /** An unsafe vehicle is a problem of the run, so the office sees it on the board at once. */
  inspect(
    member: Member,
    driverId: string,
    runId: string,
    input: InspectVehicleInput,
  ): Promise<void> {
    const { companyId } = member;
    const { phase, defects, ownDefects, note, isSafe } = input;
    const inspectedAt = ago(input.secondsAgo);
    return member.run(async (tx) => {
      const run = await this.lockRun(tx, companyId, driverId, runId);
      const [shift] = run.shifts;
      if (shift === undefined && phase === 'AFTER') {
        throw conflict('shift_not_started', 'Start the shift first');
      }
      // Sent again: the first one counts, also when the office has changed the run since then.
      const checkedId = input.vehicleId ?? vehicleToCheck(run);
      const isSaved = run.inspections.some(
        (check) => check.phase === phase && check.vehicleId === checkedId,
      );
      if (isSaved) {
        return;
      }
      const vehicleId = shift?.vehicleId ?? (await this.vehicleToStart(tx, run, inspectedAt));
      if (vehicleId !== checkedId) {
        throw conflict('vehicle_changed', 'The run has another vehicle now');
      }
      const values = { vehicleId, phase, defects, ownDefects, note, isSafe };
      const { id } = await tx.vehicleInspection.create({
        data: {
          companyId,
          runId,
          driverId,
          shiftId: shift?.id ?? null,
          ...values,
          inspectedAt: this.stepTime(inspectedAt, shift === undefined ? [] : [shift.startedAt]),
        },
      });
      await this.audit.record(tx, member, {
        action: 'CREATE',
        entityType: 'vehicle_inspection',
        entityId: id,
        after: { ...values, defects: defects.join(', '), ownDefects: ownDefects.join(', ') },
      });
      if (!isSafe) {
        const { timezone } = await this.settings(tx, companyId);
        const problem = {
          type: 'BREAKDOWN',
          severity: PROBLEM_SEVERITY.BREAKDOWN,
          description: note ?? '',
          status: 'OPEN',
          runId,
          driverId,
          vehicleId,
        };
        const happenedOn = toLocal(inspectedAt, timezone).day;
        const incident = await tx.incident.create({
          data: { companyId, happenedOn: new Date(happenedOn), ...problem },
        });
        await this.audit.record(tx, member, {
          action: 'CREATE',
          entityType: 'incident',
          entityId: incident.id,
          after: { happenedOn, ...problem },
        });
      }
    });
  }

  /**
   * Looks only for the shift and not for the run, because the office can give the run to
   * another driver while the phone has no internet.
   */
  savePositions(
    { companyId, run }: Member,
    driverId: string,
    runId: string,
    { positions }: SavePositionsInput,
  ): Promise<void> {
    return run(async (tx) => {
      const shift = await tx.driverShift.findFirst({ where: { companyId, driverId, runId } });
      if (shift === null) {
        throw conflict('shift_not_started', 'Start the shift first');
      }
      await tx.driverPosition.createMany({
        data: positions
          .map(({ secondsAgo, ...position }) => ({
            ...position,
            companyId,
            shiftId: shift.id,
            recordedAt: ago(secondsAgo),
          }))
          .filter(({ recordedAt }) => isDuringShift(recordedAt, shift)),
        skipDuplicates: true,
      });
    });
  }

  step(member: Member, driverId: string, tripId: string, input: DriverStepInput): Promise<void> {
    const { companyId } = member;
    const { requestId, from, to, location, signature, unsignedReason, odometer } = input;
    return this.saving(() =>
      member.run(async (tx) => {
        await tx.$queryRaw`SELECT id FROM "trip" WHERE id = ${tripId}::uuid FOR UPDATE`;
        const trip = await tx.trip.findFirst({
          where: { id: tripId, companyId, run: { driverId } },
          include: {
            run: { include: { shifts: { where: { driverId } } } },
            events: { orderBy: { id: 'desc' } },
          },
        });
        if (trip?.run == null) {
          throw notFound();
        }
        if (trip.events.some((event) => event.requestId === requestId)) {
          return;
        }
        const [shift] = trip.run.shifts;
        if (shift === undefined || shift.endedAt !== null) {
          throw conflict('shift_not_started', 'Start the shift first');
        }
        if (trip.status !== from) {
          throw conflict('changed_meanwhile', 'Another person has just changed this trip');
        }
        if (!driverSteps(from).includes(to)) {
          throw conflict('step_not_allowed', `A driver cannot change ${from} to ${to}`);
        }

        const happenedAt = this.stepTime(ago(input.secondsAgo), [
          shift.startedAt,
          ...trip.events.filter((event) => event.happenedAt).map(momentOf),
        ]);
        const ends = to === 'COMPLETED' || to === 'NO_SHOW';
        await tx.trip.update({
          where: { id: tripId, companyId },
          data: {
            status: to,
            ...(to === 'NO_SHOW' && { noShowReasonId: input.noShowReasonId }),
            ...(to === 'ON_BOARD' && { pickedUpAt: happenedAt, pickupOdometer: odometer }),
            ...(to === 'COMPLETED' && {
              droppedOffAt: happenedAt,
              dropoffOdometer: odometer,
              unsignedReason: hideUnsignedReason(companyId, unsignedReason),
            }),
            ...(ends && { driverId, vehicleId: trip.run.vehicleId }),
          },
        });
        await tx.tripEvent.create({
          data: {
            companyId,
            tripId,
            fromStatus: from,
            toStatus: to,
            actorId: member.userId,
            actorName: member.actorName,
            note: input.note,
            happenedAt,
            calledAt: input.calledSecondsAgo === null ? null : ago(input.calledSecondsAgo),
            requestId,
            ...location,
          },
        });
        if (signature !== null) {
          await tx.tripSignature.create({
            data: {
              companyId,
              tripId,
              signer: signature.signer,
              name: signature.name,
              drawing: encrypt(signature.drawing, signaturePlace(companyId)),
              signedAt: happenedAt,
              actorId: member.userId,
            },
          });
        }
      }),
    );
  }

  /** Steps that were measured by a phone always stay in their order. */
  private stepTime(asked: Date, earlier: readonly Date[]): Date {
    return new Date(Math.max(asked.getTime(), ...earlier.map((moment) => moment.getTime())));
  }

  private async lockRun(tx: Transaction, companyId: string, driverId: string, runId: string) {
    await tx.$queryRaw`SELECT id FROM "run" WHERE id = ${runId}::uuid FOR UPDATE`;
    const run = await tx.run.findFirst({
      where: { id: runId, companyId, driverId },
      include: { shifts: { where: { driverId } }, inspections: { where: { driverId } } },
    });
    if (run === null) {
      throw notFound();
    }
    return run;
  }

  /** The vehicle of a run that the driver can check and start at this moment. */
  private async vehicleToStart(
    tx: Transaction,
    run: Prisma.RunGetPayload<object>,
    moment: Date,
  ): Promise<string> {
    if (run.status !== 'PLANNED' && run.status !== 'ACTIVE') {
      throw conflict('run_closed', 'The run is finished or cancelled');
    }
    const { timezone } = await this.settings(tx, run.companyId);
    // Until the end of the next day, for night runs and drivers who start late.
    const day = Date.parse(toLocal(moment, timezone).day);
    if (![0, DAY_MS].includes(day - run.serviceDate.getTime())) {
      throw conflict('run_other_day', 'The run is not today');
    }
    if (run.vehicleId === null) {
      throw conflict('run_without_vehicle', 'The run has no vehicle');
    }
    return run.vehicleId;
  }

  private settings(tx: Transaction, companyId: string) {
    return tx.companySettings.findUniqueOrThrow({ where: { companyId } });
  }

  private async saving(save: () => Promise<void>): Promise<void> {
    try {
      await save();
    } catch (error) {
      // The database allows one open shift for each driver.
      if (isUniqueViolation(error)) {
        throw conflict('shift_open', 'Finish the other shift first');
      }
      if (isReferenceViolation(error)) {
        throw invalid({ noShowReasonId: 'invalid_value' });
      }
      throw error;
    }
  }
}

function toDriverRun(row: WorkRow, before: InspectionForm): DriverRun {
  const [shift] = row.shifts;
  const inspected = checkedPhases(row);
  const { needsCheck, isUnsafe } = startCheckOf(row, before);
  return {
    id: row.id,
    name: row.name,
    serviceDate: dayOf(row.serviceDate),
    startTime: row.startTime,
    endTime: row.endTime,
    breaks: row.breaks,
    garageName: row.garage?.name ?? null,
    vehicleName: row.vehicle && vehicleName(row.vehicle),
    vehicleHasLift: row.vehicle?.hasLift ?? false,
    vehicleId: vehicleToCheck(row),
    inspected,
    needsCheck,
    isUnsafe,
    notes: row.notes,
    shift: shift
      ? {
          startedAt: shift.startedAt.toISOString(),
          endedAt: isoOf(shift.endedAt),
          // The app compares the last reading with it, so it must be from the same vehicle.
          startOdometer: row.vehicleId === shift.vehicleId ? shift.startOdometer : null,
          inspected,
        }
      : null,
    trips: row.trips.map(toDriverTrip),
    version: planVersion(row, row.trips),
    readVersion: row.readings[0]?.planVersion ?? null,
  };
}

function toDriverTrip(row: WorkRow['trips'][number]): DriverTrip {
  const { member } = row;
  // The same status twice is a change of the driver and not an arrival.
  const arrival = row.events.find(({ fromStatus }) => fromStatus !== 'ARRIVED');
  return {
    id: row.id,
    number: row.number,
    status: row.status,
    passengerName: personName(member),
    passengerPhone: member.mobile ?? member.phone,
    passengerAlert: member.alert,
    pickupAt: isoOf(row.pickupAt),
    pickupUntil: isoOf(row.pickupUntil),
    appointmentAt: isoOf(row.appointmentAt),
    pickup: placeOf(row.pickupLabel, row.pickupAddress),
    stops: row.stops.map(({ label, address }) => placeOf(label, address)),
    dropoff: placeOf(row.dropoffLabel, row.dropoffAddress),
    levelOfService: row.levelOfService.name,
    escorts: row.escorts,
    careAttendants: row.careAttendants,
    notes: notesOf(row),
    arrivedAt: arrival === undefined ? null : momentOf(arrival).toISOString(),
    pickupOdometer: row.pickupOdometer,
    dropoffOdometer: row.dropoffOdometer,
  };
}
