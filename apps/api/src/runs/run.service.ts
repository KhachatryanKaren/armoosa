import {
  RUN_GROUP_PARTS,
  type ChangedRuns,
  type ChangeRunsInput,
  type RecordQuery,
  type RunGroup,
} from '@armoosa/contracts';
import { together, type Prisma, type Transaction } from '@armoosa/database';
import { isCancelled, type Weekday } from '@armoosa/domain';
import { Injectable } from '@nestjs/common';
import { AuditService, changedValues } from '../audit/audit.service.js';
import type { Member } from '../auth/access.js';
import { conflict, invalid } from '../common/app-error.js';
import { listFilter } from '../records/record.service.js';
import { crewOf, personName, RUN_INCLUDE, vehicleName } from '../trips/trip-data.js';

const CHOSEN = {
  ...RUN_INCLUDE,
  trips: { select: { id: true, status: true } },
} as const satisfies Prisma.RunInclude;
type ChosenRun = Prisma.RunGetPayload<{ include: typeof CHOSEN }>;
type Crew = Pick<Extract<ChangeRunsInput, { action: 'assign' }>, 'driverId' | 'vehicleId'>;

const dayOf = (date: Date) => date.toISOString().slice(0, 10);
const openTrips = ({ trips }: ChosenRun) => trips.filter(({ status }) => !isCancelled(status));

@Injectable()
export class RunService {
  constructor(private readonly audit: AuditService) {}

  groups({ companyId, run }: Member, query: RecordQuery): Promise<RunGroup[]> {
    return run(async (tx) => {
      const where: Prisma.RunWhereInput = {
        ...(await listFilter(tx, companyId, 'runs', query)),
        runScheduleId: { not: null },
      };
      const [counts, planned] = await together(
        () =>
          tx.run.groupBy({
            by: [
              'runScheduleId',
              'unitId',
              'driverId',
              'vehicleId',
              'startTime',
              'endTime',
              'status',
            ],
            where,
            _count: true,
            _min: { serviceDate: true },
            _max: { serviceDate: true },
          }),
        () =>
          tx.run.findMany({
            where: { AND: [where, { status: 'PLANNED' }] },
            select: { id: true, runScheduleId: true },
            orderBy: [{ serviceDate: 'asc' }, { id: 'asc' }],
          }),
      );
      const idsOf = (name: 'runScheduleId' | 'unitId' | 'driverId' | 'vehicleId') => ({
        companyId,
        id: { in: [...new Set(counts.flatMap((part) => part[name] ?? []))] },
      });
      const [schedules, units, drivers, vehicles] = await together(
        () => tx.runSchedule.findMany({ where: idsOf('runScheduleId'), orderBy: { name: 'asc' } }),
        () => tx.unit.findMany({ where: idsOf('unitId') }),
        () => tx.driver.findMany({ where: idsOf('driverId') }),
        () => tx.vehicle.findMany({ where: idsOf('vehicleId') }),
      );
      return schedules.flatMap(({ id: scheduleId, name, weekdays }) => {
        const parts = counts.filter(({ runScheduleId }) => runScheduleId === scheduleId);
        const [first] = parts;
        const days = parts
          .flatMap(({ _min, _max }) => [_min.serviceDate, _max.serviceDate])
          .flatMap((day) => (day === null ? [] : [dayOf(day)]))
          .sort();
        const [firstDay, lastDay] = [days[0], days.at(-1)];
        if (first === undefined || firstDay === undefined || lastDay === undefined) {
          return [];
        }
        const { unitId, driverId, vehicleId, startTime, endTime } = first;
        const driver = drivers.find(({ id }) => id === driverId);
        const vehicle = vehicles.find(({ id }) => id === vehicleId);
        return [
          {
            id: scheduleId,
            name,
            weekdays: weekdays as Weekday[],
            startTime,
            endTime,
            unitName: units.find(({ id }) => id === unitId)?.number ?? null,
            driverName: driver === undefined ? null : personName(driver),
            vehicleName: vehicle === undefined ? null : vehicleName(vehicle),
            differs: RUN_GROUP_PARTS.filter((name) =>
              parts.some((part) =>
                name === 'workHours'
                  ? part.startTime !== startTime || part.endTime !== endTime
                  : part[name] !== first[name],
              ),
            ),
            status: parts.every(({ status }) => status === first.status) ? first.status : null,
            runs: parts.reduce((sum, { _count }) => sum + _count, 0),
            firstDay,
            lastDay,
            plannedIds: planned
              .filter(({ runScheduleId }) => runScheduleId === scheduleId)
              .map(({ id }) => id),
          },
        ];
      });
    });
  }

  /** Runs that started meanwhile are left out, and the person hears how many. */
  changeMany(member: Member, input: ChangeRunsInput): Promise<ChangedRuns> {
    const { companyId } = member;
    const { runIds } = input;
    return member.run(async (tx) => {
      // Nobody can start these runs or put a trip on them until this is finished.
      await tx.$queryRaw`
        SELECT id FROM "run" WHERE id = ANY(${runIds}::uuid[]) ORDER BY id FOR UPDATE`;
      const runs = await tx.run.findMany({
        where: { companyId, id: { in: runIds }, status: 'PLANNED' },
        include: CHOSEN,
      });
      const closed = runIds.length - runs.length;
      if (input.action === 'assign') {
        const { driverId, vehicleId } = input;
        await this.assign(tx, member, runs, {
          ...(driverId !== undefined && { driverId }),
          ...(vehicleId !== undefined && { vehicleId }),
        });
        return { changed: runs.length, closed, withTrips: 0 };
      }
      const empty = runs.filter((run) => openTrips(run).length === 0);
      await this.cancel(tx, member, empty);
      return { changed: empty.length, closed, withTrips: runs.length - empty.length };
    });
  }

  private async assign(
    tx: Transaction,
    member: Member,
    runs: readonly ChosenRun[],
    crew: Crew,
  ): Promise<void> {
    const { companyId } = member;
    const { driverId, vehicleId } = crew;
    const [driver, vehicle] = await together(
      async () => (driverId ? tx.driver.findFirst({ where: { companyId, id: driverId } }) : null),
      async () =>
        vehicleId ? tx.vehicle.findFirst({ where: { companyId, id: vehicleId } }) : null,
    );
    if (driverId && driver === null) {
      throw invalid({ driverId: 'unknown_reference' });
    }
    if (vehicleId && vehicle === null) {
      throw invalid({ vehicleId: 'unknown_reference' });
    }
    if (driver !== null && driver.status !== 'ACTIVE') {
      throw conflict('driver_not_active', 'The driver is not active');
    }
    if (vehicle !== null && vehicle.status !== 'ACTIVE') {
      throw conflict('vehicle_not_active', 'The vehicle is not active');
    }

    const changed = runs.flatMap((run) => {
      const changes = changedValues({ driverId: run.driverId, vehicleId: run.vehicleId }, crew);
      const after = {
        driver: driverId === undefined ? run.driver : driver,
        vehicle: vehicleId === undefined ? run.vehicle : vehicle,
      };
      return changes === null ? [] : [{ run, changes, after }];
    });
    await tx.run.updateMany({
      where: { companyId, id: { in: changed.map(({ run }) => run.id) } },
      data: crew,
    });
    await tx.tripEvent.createMany({
      data: changed.flatMap(({ run, after }) =>
        openTrips(run).map(({ id: tripId, status }) => ({
          companyId,
          tripId,
          // The same status twice: only the driver or vehicle has changed.
          fromStatus: status,
          toStatus: status,
          actorId: member.userId,
          actorName: member.actorName,
          note: `${crewOf(run)} → ${crewOf(after)}`,
        })),
      ),
    });
    await this.audit.recordMany(
      tx,
      member,
      changed.map(({ run, changes }) => ({
        action: 'UPDATE',
        entityType: 'run',
        entityId: run.id,
        ...changes,
      })),
    );
  }

  private async cancel(tx: Transaction, member: Member, runs: readonly ChosenRun[]): Promise<void> {
    const { companyId } = member;
    await tx.run.updateMany({
      where: { companyId, id: { in: runs.map(({ id }) => id) } },
      data: { status: 'CANCELLED' },
    });
    await this.audit.recordMany(
      tx,
      member,
      runs.map(({ id }) => ({
        action: 'UPDATE',
        entityType: 'run',
        entityId: id,
        before: { status: 'PLANNED' },
        after: { status: 'CANCELLED' },
      })),
    );
  }
}
