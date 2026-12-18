import {
  MAX_RUN_DIFFERENCES,
  PLANNED_RUN_FIELDS,
  type RunDifference,
  type UpdatedRuns,
} from '@armoosa/contracts';
import { isUniqueViolation, type Prisma, type Transaction } from '@armoosa/database';
import { isCancelled, PLANNED_STATUSES, scheduledDays, sortBreaks, toLocal } from '@armoosa/domain';
import { Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import type { Member } from '../auth/access.js';
import { conflict, notFound } from '../common/app-error.js';
import { crewOf, personName, RUN_INCLUDE, vehicleName } from '../trips/trip-data.js';

/** History of runs that were changed here, so they are not taken for changes by hand. */
const UPDATED_RUN = 'scheduled_run';

type Run = Prisma.RunGetPayload<{
  include: typeof RUN_INCLUDE & { trips: { select: { id: true; status: true } } };
}>;
type Schedule = Prisma.RunScheduleGetPayload<{ include: typeof RUN_INCLUDE }>;
type PlannedField = (typeof PLANNED_RUN_FIELDS)[number];

interface Comparison {
  readonly run: Run;
  readonly difference: RunDifference;
}

const dayOf = (date: Date) => date.toISOString().slice(0, 10);
const runsChanged = () => conflict('runs_changed', 'The runs are not the same as in the list');

function readable(plan: Run | Schedule, field: PlannedField): string | number | null {
  switch (field) {
    case 'unitId':
      return plan.unit?.number ?? null;
    case 'driverId':
      return plan.driver && personName(plan.driver);
    case 'vehicleId':
      return plan.vehicle && vehicleName(plan.vehicle);
    case 'vehicleGroupId':
      return plan.vehicleGroup?.name ?? null;
    case 'garageId':
      return plan.garage?.name ?? null;
    case 'breaks':
      return sortBreaks(plan.startTime, plan.breaks).join(', ') || null;
    default:
      return plan[field];
  }
}

/** Brings runs that were created earlier in line with their changed schedule. */
@Injectable()
export class RunUpdateService {
  constructor(private readonly audit: AuditService) {}

  differences({ companyId, run }: Member, scheduleId: string): Promise<RunDifference[]> {
    return run(async (tx) => {
      const schedule = await this.schedule(tx, companyId, scheduleId);
      return (await this.compare(tx, schedule)).map(({ difference }) => difference);
    });
  }

  async update(
    member: Member,
    scheduleId: string,
    runIds: readonly string[],
  ): Promise<UpdatedRuns> {
    try {
      return await member.run(async (tx) => {
        const { companyId } = member;
        const schedule = await this.schedule(tx, companyId, scheduleId);
        // Nobody can put a trip on these runs until this is finished.
        await tx.$queryRaw`
          SELECT id FROM "run" WHERE "run_schedule_id" = ${scheduleId}::uuid ORDER BY id FOR UPDATE`;
        const chosen = (await this.compare(tx, schedule)).filter(({ run }) =>
          runIds.includes(run.id),
        );
        if (
          chosen.length !== new Set(runIds).size ||
          chosen.some(({ difference }) => difference.blocked !== null)
        ) {
          throw runsChanged();
        }
        for (const { run, difference } of chosen) {
          if (difference.action === 'cancel') {
            await this.cancel(tx, member, run);
          } else {
            await this.adjust(tx, member, schedule, run, difference);
          }
        }
        const cancelled = chosen.filter(({ difference }) => difference.action === 'cancel').length;
        return { updated: chosen.length - cancelled, cancelled };
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw runsChanged();
      }
      throw error;
    }
  }

  private async schedule(tx: Transaction, companyId: string, id: string): Promise<Schedule> {
    const schedule = await tx.runSchedule.findFirst({
      where: { id, companyId },
      include: RUN_INCLUDE,
    });
    if (schedule === null) {
      throw notFound();
    }
    return schedule;
  }

  private async compare(tx: Transaction, schedule: Schedule): Promise<Comparison[]> {
    const { companyId } = schedule;
    const { timezone } = await tx.companySettings.findUniqueOrThrow({ where: { companyId } });
    const runs = await tx.run.findMany({
      where: {
        companyId,
        runScheduleId: schedule.id,
        status: 'PLANNED',
        serviceDate: { gte: new Date(toLocal(new Date(), timezone).day) },
      },
      include: { ...RUN_INCLUDE, trips: { select: { id: true, status: true } } },
      orderBy: [{ serviceDate: 'asc' }, { id: 'asc' }],
      take: MAX_RUN_DIFFERENCES,
    });
    const byHand = await this.changedByHand(
      tx,
      companyId,
      runs.map(({ id }) => id),
    );
    // A name can be used once a day.
    const sameName = await tx.run.findMany({
      where: {
        companyId,
        name: schedule.name,
        serviceDate: { in: runs.map(({ serviceDate }) => serviceDate) },
      },
    });

    return runs.flatMap((run) => {
      const day = dayOf(run.serviceDate);
      const isPlanned = this.hasRunOn(schedule, day);
      const fields = PLANNED_RUN_FIELDS.filter(
        (field) => String(run[field] ?? '') !== String(schedule[field] ?? ''),
      );
      if (isPlanned && fields.length === 0) {
        return [];
      }
      const trips = run.trips.filter(({ status }) => !isCancelled(status));
      const hasStarted = trips.some(
        ({ status }) => !PLANNED_STATUSES.some((planned) => planned === status),
      );
      const isTaken = sameName.some(
        (other) => other.id !== run.id && dayOf(other.serviceDate) === day,
      );
      let blocked: RunDifference['blocked'] = null;
      if (hasStarted) {
        blocked = 'started';
      } else if (!isPlanned && trips.length > 0) {
        blocked = 'has_trips';
      } else if (isPlanned && isTaken) {
        blocked = 'name_taken';
      }
      const changed = byHand.get(run.id) ?? new Set();
      const difference: RunDifference = {
        runId: run.id,
        name: run.name,
        day,
        action: isPlanned ? 'update' : 'cancel',
        changes: isPlanned
          ? fields.map((field) => ({
              field,
              before: readable(run, field),
              after: readable(schedule, field),
            }))
          : [],
        trips: trips.length,
        // A run moved to a day without a plan was moved on purpose.
        changedByHand: isPlanned
          ? fields.some((field) => changed.has(field))
          : changed.has('serviceDate'),
        blocked,
      };
      return [{ run, difference }];
    });
  }

  private hasRunOn({ status, weekdays, validFrom, validTo }: Schedule, day: string): boolean {
    const plan = { weekdays, validFrom: dayOf(validFrom), validTo: validTo && dayOf(validTo) };
    return status === 'ACTIVE' && scheduledDays(plan, day, day).length > 0;
  }

  /** The values of each run that a person has changed since the schedule was last applied. */
  private async changedByHand(
    tx: Transaction,
    companyId: string,
    runIds: readonly string[],
  ): Promise<ReadonlyMap<string, ReadonlySet<string>>> {
    const events = await tx.auditEvent.findMany({
      where: {
        companyId,
        action: 'UPDATE',
        entityType: { in: ['run', UPDATED_RUN] },
        entityId: { in: [...runIds] },
      },
      orderBy: { id: 'asc' },
    });
    const changed = new Map<string, Set<string>>();
    for (const { entityType, entityId, after } of events) {
      const known = entityType === UPDATED_RUN ? undefined : changed.get(entityId);
      const fields = entityType === UPDATED_RUN ? [] : Object.keys(after ?? {});
      changed.set(entityId, new Set([...(known ?? []), ...fields]));
    }
    return changed;
  }

  private async cancel(tx: Transaction, member: Member, { id, companyId }: Run): Promise<void> {
    await tx.run.update({ where: { id, companyId }, data: { status: 'CANCELLED' } });
    await this.audit.record(tx, member, {
      action: 'UPDATE',
      entityType: UPDATED_RUN,
      entityId: id,
      before: { status: 'PLANNED' },
      after: { status: 'CANCELLED' },
    });
  }

  private async adjust(
    tx: Transaction,
    member: Member,
    schedule: Schedule,
    run: Run,
    { changes }: RunDifference,
  ): Promise<void> {
    const { id, companyId } = run;
    const pick = (plan: Run | Schedule) =>
      Object.fromEntries(changes.map(({ field }) => [field, plan[field]]));
    const before = pick(run);
    const after = pick(schedule);
    // Only a new choice is checked, as when a run is changed by hand.
    if ('driverId' in after && schedule.driver && schedule.driver.status !== 'ACTIVE') {
      throw conflict('driver_not_active', 'The driver of the schedule is not active');
    }
    if ('vehicleId' in after && schedule.vehicle && schedule.vehicle.status !== 'ACTIVE') {
      throw conflict('vehicle_not_active', 'The vehicle of the schedule is not active');
    }
    await tx.run.update({ where: { id, companyId }, data: after });
    if ('driverId' in after || 'vehicleId' in after) {
      await tx.tripEvent.createMany({
        data: run.trips
          .filter(({ status }) => !isCancelled(status))
          .map(({ id: tripId, status }) => ({
            companyId,
            tripId,
            // The same status twice: only the driver or vehicle has changed.
            fromStatus: status,
            toStatus: status,
            actorId: member.userId,
            actorName: member.actorName,
            note: `${crewOf(run)} → ${crewOf(schedule)}`,
          })),
      });
    }
    await this.audit.record(tx, member, {
      action: 'UPDATE',
      entityType: UPDATED_RUN,
      entityId: id,
      before,
      after,
    });
  }
}
