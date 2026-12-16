import type { Deadline, Overview, RunProblem } from '@armoosa/contracts';
import { together, type Transaction } from '@armoosa/database';
import {
  bySeverity,
  can,
  isCancelled,
  toLocal,
  type Permission,
  type TripStatus,
} from '@armoosa/domain';
import { Controller, Get } from '@nestjs/common';
import { CurrentMember, RequiresOffice, type Member } from '../auth/access.js';
import { toProblem } from '../problems/problem.service.js';

const DEADLINE_DAYS = 30;
const DEADLINE_COUNT = 20;
const PROBLEM_COUNT = 50;

const VEHICLE_DATES = ['insuranceExpiresOn', 'registrationExpiresOn', 'inspectionDueOn'] as const;

async function tripsToday(tx: Transaction, companyId: string): Promise<Overview['today']> {
  const { timezone } = await tx.companySettings.findUniqueOrThrow({ where: { companyId } });
  const groups = await tx.trip.groupBy({
    by: ['status'],
    where: { companyId, serviceDate: new Date(toLocal(new Date(), timezone).day) },
    _count: true,
  });
  const count = (isCounted: (status: TripStatus) => boolean) =>
    groups.reduce((sum, { status, _count }) => (isCounted(status) ? sum + _count : sum), 0);
  return {
    trips: count((status) => !isCancelled(status)),
    unassigned: count((status) => status === 'SCHEDULED'),
    willCalls: count((status) => status === 'WILL_CALL'),
    inProgress: count((status) => ['EN_ROUTE', 'ARRIVED', 'ON_BOARD'].includes(status)),
    completed: count((status) => status === 'COMPLETED'),
  };
}

/** Open problems of every day, so one from yesterday is not forgotten. */
async function openProblems(tx: Transaction, companyId: string): Promise<RunProblem[]> {
  const incidents = await tx.incident.findMany({
    where: { companyId, status: 'OPEN', runId: { not: null } },
    include: { run: true },
    orderBy: { id: 'desc' },
    take: PROBLEM_COUNT,
  });
  return incidents
    .flatMap(({ run, ...incident }) =>
      run === null
        ? []
        : [
            {
              ...toProblem(incident),
              runName: run.name,
              day: run.serviceDate.toISOString().slice(0, 10),
            },
          ],
    )
    .sort(bySeverity);
}

async function vehicleDeadlines(tx: Transaction, companyId: string, until: Date) {
  const vehicles = await tx.vehicle.findMany({
    where: {
      companyId,
      status: { not: 'RETIRED' },
      OR: VEHICLE_DATES.map((field) => ({ [field]: { lte: until } })),
    },
  });
  return vehicles.flatMap((vehicle) =>
    VEHICLE_DATES.map((field) => ({
      kind: 'vehicles' as const,
      recordId: vehicle.id,
      name: `${vehicle.fleetNumber} ${vehicle.plate}`,
      field,
      date: vehicle[field],
    })),
  );
}

async function driverDeadlines(tx: Transaction, companyId: string, until: Date) {
  const [drivers, credentials] = await together(
    () =>
      tx.driver.findMany({
        where: { companyId, status: { not: 'INACTIVE' }, licenseExpiresOn: { lte: until } },
      }),
    () =>
      tx.driverCredential.findMany({
        where: { companyId, expiresOn: { lte: until }, driver: { status: { not: 'INACTIVE' } } },
        include: { driver: true },
      }),
  );
  return [
    ...drivers.map((driver) => ({
      kind: 'drivers' as const,
      recordId: driver.id,
      name: `${driver.firstName} ${driver.lastName}`,
      field: 'licenseExpiresOn',
      date: driver.licenseExpiresOn,
    })),
    ...credentials.map(({ id, driver, type, expiresOn }) => ({
      kind: 'driverCredentials' as const,
      recordId: id,
      name: `${driver.firstName} ${driver.lastName}`,
      field: type,
      date: expiresOn,
    })),
  ];
}

@Controller('companies/:companyId/overview')
export class OverviewController {
  /** Everybody in the office may ask. Each part is added only with its own permission. */
  @Get()
  @RequiresOffice()
  read(@CurrentMember() member: Member): Promise<Overview> {
    const { companyId } = member;
    const active = { companyId, status: 'ACTIVE' };
    const until = new Date(Date.now() + DEADLINE_DAYS * 86_400_000);

    return member.run(async (tx) => {
      const overview: Overview = { deadlines: [] };
      const deadlines: (Omit<Deadline, 'date'> & { date: Date | null })[] = [];

      const parts: readonly (readonly [Permission, () => Promise<unknown>])[] = [
        ['trips:view', async () => (overview.today = await tripsToday(tx, companyId))],
        ['dispatch:view', async () => (overview.problems = await openProblems(tx, companyId))],
        [
          'members:view',
          async () => (overview.activeMembers = await tx.member.count({ where: active })),
        ],
        [
          'vehicles:view',
          async () => (overview.activeVehicles = await tx.vehicle.count({ where: active })),
        ],
        [
          'vehicles:view',
          async () => deadlines.push(...(await vehicleDeadlines(tx, companyId, until))),
        ],
        [
          'drivers:view',
          async () => (overview.activeDrivers = await tx.driver.count({ where: active })),
        ],
        [
          'drivers:view',
          async () => deadlines.push(...(await driverDeadlines(tx, companyId, until))),
        ],
        [
          'costs:view',
          async () =>
            (overview.openIncidents = await tx.incident.count({
              where: { companyId, status: 'OPEN' },
            })),
        ],
      ];
      await together(...parts.filter(([needed]) => can(member, needed)).map(([, read]) => read));

      overview.deadlines = deadlines
        .flatMap(({ date, ...rest }) =>
          date !== null && date <= until
            ? [{ ...rest, date: date.toISOString().slice(0, 10) }]
            : [],
        )
        .sort((a, b) => a.date.localeCompare(b.date))
        .slice(0, DEADLINE_COUNT);
      return overview;
    });
  }
}
