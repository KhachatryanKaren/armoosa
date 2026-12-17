import {
  overviewBoxSchema,
  overviewLayoutSchema,
  FIRST_STEPS,
  type Deadline,
  type FirstStep,
  type Overview,
  type OverviewLayout,
  type Pickup,
  type RunProblem,
} from '@armoosa/contracts';
import { together, type Transaction } from '@armoosa/database';
import {
  arrangeBoxes,
  bySeverity,
  can,
  isCancelled,
  toLocal,
  type OverviewBox,
  type Permission,
  type TripStatus,
} from '@armoosa/domain';
import { Body, Controller, Get, HttpCode, HttpStatus, Put } from '@nestjs/common';
import { CurrentMember, RequiresOffice, type Member } from '../auth/access.js';
import { QuietChange } from '../changes/change.interceptor.js';
import { OPEN_DEFECTS } from '../inspections/inspection.controller.js';
import { toProblem } from '../problems/problem.service.js';
import { personName } from '../trips/trip-data.js';

const DEADLINE_DAYS = 30;
const DEADLINE_COUNT = 20;
const PROBLEM_COUNT = 50;
const PICKUP_COUNT = 8;

const VEHICLE_DATES = ['insuranceExpiresOn', 'registrationExpiresOn', 'inspectionDueOn'] as const;

/** A box that does not exist any more is left out. */
async function chosenBoxes(tx: Transaction, membershipId: string): Promise<OverviewBox[]> {
  const { overviewBoxes } = await tx.membership.findUniqueOrThrow({
    where: { id: membershipId },
    select: { overviewBoxes: true },
  });
  const saved: unknown[] = Array.isArray(overviewBoxes) ? overviewBoxes : [];
  return arrangeBoxes(saved.flatMap((box) => overviewBoxSchema.safeParse(box).data ?? []));
}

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

interface PickupRow {
  readonly tripId: string;
  readonly status: TripStatus;
  readonly firstName: string;
  readonly lastName: string;
  readonly pickupAt: Date;
  readonly from: string;
  readonly to: string;
  readonly runName: string | null;
}

/** The database finds the day and the names itself, so it is one question and not three. */
async function nextPickups(tx: Transaction, companyId: string): Promise<Pickup[]> {
  const rows = await tx.$queryRaw<PickupRow[]>`
    SELECT t.id AS "tripId", t.status, m.first_name AS "firstName", m.last_name AS "lastName",
      t.pickup_at AS "pickupAt", r.name AS "runName",
      COALESCE(t.pickup_label, t.pickup_address) AS "from",
      COALESCE(t.dropoff_label, t.dropoff_address) AS "to"
    FROM "company_settings" s
    JOIN "trip" t ON t.company_id = s.company_id
      AND t.service_date = (now() AT TIME ZONE s.timezone)::date
    JOIN "member" m ON m.company_id = t.company_id AND m.id = t.member_id
    LEFT JOIN "run" r ON r.company_id = t.company_id AND r.id = t.run_id
    WHERE s.company_id = ${companyId}::uuid
      AND t.status IN ('SCHEDULED', 'ASSIGNED', 'EN_ROUTE', 'ARRIVED')
      AND t.pickup_at IS NOT NULL
    ORDER BY t.pickup_at, t.id
    LIMIT ${PICKUP_COUNT}`;
  return rows.map(({ firstName, lastName, pickupAt, ...row }) => ({
    ...row,
    memberName: personName({ firstName, lastName }),
    pickupAt: pickupAt.toISOString(),
  }));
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

/** Who may do a step. Somebody without the right does not see it. */
const STEP_PERMISSIONS: Record<FirstStep, Permission> = {
  COMPANY: 'settings:edit',
  PAYERS: 'payers:edit',
  MEMBERS: 'members:edit',
  DRIVERS: 'drivers:edit',
  VEHICLES: 'vehicles:edit',
  TRIPS: 'trips:edit',
};

async function firstSteps(tx: Transaction, member: Member): Promise<Overview['firstSteps']> {
  const { companyId } = member;
  const [done] = await tx.$queryRaw<Record<FirstStep, boolean>[]>`
    SELECT s.billing_address IS NOT NULL AS "COMPANY",
      EXISTS (SELECT 1 FROM "payer" WHERE company_id = s.company_id) AS "PAYERS",
      EXISTS (SELECT 1 FROM "member" WHERE company_id = s.company_id) AS "MEMBERS",
      EXISTS (SELECT 1 FROM "driver" WHERE company_id = s.company_id) AS "DRIVERS",
      EXISTS (SELECT 1 FROM "vehicle" WHERE company_id = s.company_id) AS "VEHICLES",
      EXISTS (SELECT 1 FROM "trip" WHERE company_id = s.company_id) AS "TRIPS"
    FROM "company_settings" s WHERE s.company_id = ${companyId}::uuid`;
  return done === undefined || done.TRIPS
    ? undefined
    : FIRST_STEPS.filter((name) => can(member, STEP_PERMISSIONS[name])).map((name) => ({
        name,
        isDone: done[name],
      }));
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
    const { companyId, membershipId } = member;
    const active = { companyId, status: 'ACTIVE' };
    const until = new Date(Date.now() + DEADLINE_DAYS * 86_400_000);

    return member.run(async (tx) => {
      const overview: Overview = { boxes: [], deadlines: [] };
      const deadlines: (Omit<Deadline, 'date'> & { date: Date | null })[] = [];

      const parts: readonly (readonly [Permission, () => Promise<unknown>])[] = [
        ['trips:view', async () => (overview.today = await tripsToday(tx, companyId))],
        ['trips:view', async () => (overview.pickups = await nextPickups(tx, companyId))],
        ['settings:edit', async () => (overview.firstSteps = await firstSteps(tx, member))],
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
          async () =>
            (overview.openDefects = await tx.vehicleInspection.count({
              where: { companyId, ...OPEN_DEFECTS },
            })),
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
      await together(
        async () => (overview.boxes = await chosenBoxes(tx, membershipId)),
        ...parts.filter(([needed]) => can(member, needed)).map(([, read]) => read),
      );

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

  /** Only the own page of this person, so nobody else is told about it. */
  @Put('boxes')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequiresOffice()
  @QuietChange()
  arrange(
    @CurrentMember() { membershipId, run }: Member,
    @Body({ schema: overviewLayoutSchema }) { boxes }: OverviewLayout,
  ): Promise<void> {
    return run(async (tx) => {
      await tx.membership.update({ where: { id: membershipId }, data: { overviewBoxes: boxes } });
    });
  }
}
