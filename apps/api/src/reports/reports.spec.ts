import {
  createdInvitationSchema,
  recordSchema,
  reportSchema,
  tripSchema,
  type RecordKind,
  type Report,
  type ReportCell,
} from '@armoosa/contracts';
import type { Permission, ReportName } from '@armoosa/domain';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { startTestApi, type Browser, type TestApi } from '../testing.js';

const PERIOD = 'from=2026-01-01&to=2026-01-31';

/** Rows as objects, which is easier to read in a test. */
const named = ({ columns }: Report, row: readonly ReportCell[] | null | undefined) =>
  Object.fromEntries(columns.map(({ name }, index) => [name, row?.[index]]));
const rowsOf = (report: Report) => report.rows.map((row) => named(report, row));

describe('reports', () => {
  let api: TestApi;
  let owner: Browser;
  let companyId: string;
  let companyNumber = 0;
  let ids: Record<'level' | 'rate' | 'payer' | 'driver' | 'vehicle' | 'member', string>;

  const path = (rest: string, company = companyId) => `/api/v1/companies/${company}/${rest}`;

  async function add(kind: RecordKind, fields: object): Promise<string> {
    const response = await owner.post(path(`records/${kind}`)).send(fields);
    expect(response.status, `${kind}: ${JSON.stringify(response.body)}`).toBe(201);
    return recordSchema.parse(response.body).id;
  }

  async function trip(serviceDate: string, miles: number | null, change: object = {}) {
    const response = await owner.post(path('trips/outside')).send({
      memberId: ids.member,
      serviceDate,
      pickupTime: '09:00',
      dropoffTime: '10:30',
      pickupLabel: 'Home',
      pickupAddress: '1 Main St',
      dropoffAddress: '2 Oak Ave',
      stops: [],
      levelOfServiceId: ids.level,
      payerId: ids.payer,
      driverId: ids.driver,
      vehicleId: ids.vehicle,
      escorts: 0,
      careAttendants: 0,
      ...change,
    });
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    const { id } = tripSchema.parse(response.body);
    if (miles !== null) {
      await owner
        .put(path(`charges/${id}`))
        .send({
          loadedMiles: String(miles),
          deadheadMiles: '1.5',
          waitMinutes: 0,
          useNewRates: false,
          expectedTotal: (50 + 2 * miles).toFixed(2),
        })
        .expect(204);
    }
    return id;
  }

  const read = async (name: ReportName, query = PERIOD, by = owner) =>
    reportSchema.parse((await by.get(path(`reports/${name}?${query}`)).expect(200)).body);

  async function employee(permissions: Permission[]): Promise<Browser> {
    const response = await owner.post(path('team/invitations')).send({
      email: `${crypto.randomUUID()}@example.com`,
      firstName: 'New',
      lastName: 'Person',
      role: 'EMPLOYEE',
      permissions,
    });
    return api.join(createdInvitationSchema.parse(response.body).token);
  }

  beforeAll(async () => {
    api = await startTestApi();
  });

  afterAll(async () => {
    await api.close();
  });

  beforeEach(async () => {
    companyNumber += 1;
    const company = await api.createCompany(`reports-${companyNumber}`);
    companyId = company.companyId;
    owner = await api.join(company.token);
    ids = { level: '', rate: '', payer: '', driver: '', vehicle: '', member: '' };
    ids.level = await add('levelsOfService', {
      name: 'Ambulatory',
      positionType: 'AMBULATORY',
      capacityUnits: 1,
      requiresLift: false,
      requiresAttendant: false,
      sortOrder: 0,
      status: 'ACTIVE',
    });
    ids.rate = await add('rateSchedules', {
      name: 'Standard',
      baseFare: '50.00',
      perLoadedMile: '2.00',
      perDeadheadMile: '0',
      minimumFare: '0',
      freeWaitMinutes: 0,
      perWaitMinute: '0',
      noShowFee: '25.00',
      lateCancelFee: '15.00',
      escortFee: '0',
      status: 'ACTIVE',
    });
    ids.payer = await add('payers', {
      name: 'Golden Plan',
      type: 'MEDICAID',
      requiresAuthorization: false,
      rateScheduleId: ids.rate,
      paysNoShow: true,
      noShowWaitFrom: 'ARRIVAL',
      noShowLateGraceMinutes: 0,
      noShowEvidence: 'NONE',
      noShowWithoutArrival: 'NEVER',
      status: 'ACTIVE',
    });
    ids.driver = await add('drivers', {
      firstName: 'Dan',
      lastName: 'Driver',
      urgentButton: false,
      status: 'ACTIVE',
    });
    ids.vehicle = await add('vehicles', {
      fleetNumber: 'V-1',
      plate: 'ABC123',
      ambulatorySeats: 4,
      wheelchairPositions: 1,
      stretcherPositions: 0,
      hasLift: true,
      fuelType: 'GASOLINE',
      status: 'ACTIVE',
    });
    ids.member = await add('members', {
      firstName: 'Rose',
      lastName: 'Stone',
      sex: 'UNKNOWN',
      medicalNotes: 'Secret note',
      privateComment: 'Private',
      requiresAttendant: false,
      escorts: 0,
      careAttendants: 0,
      status: 'ACTIVE',
    });
  });

  it('lists the trips of the period with their totals', async () => {
    await trip('2026-01-10', 10.25);
    await trip('2026-01-11', null, { driverId: null });
    await trip('2026-02-01', 5);
    const report = await read('trips');
    expect(report).toMatchObject({ count: 2, withoutPrice: 1 });
    expect(rowsOf(report)).toMatchObject([
      {
        day: '2026-01-10',
        passenger: 'Rose Stone',
        status: 'COMPLETED',
        from: 'Home, 1 Main St',
        driver: 'Dan Driver',
        vehicle: 'V-1 ABC123',
        loadedMiles: '10.25',
        price: '70.50',
        isOutside: true,
        isCorrected: false,
      },
      { day: '2026-01-11', driver: null, price: null },
    ]);
    expect(named(report, report.totals)).toMatchObject({
      tripNumber: null,
      loadedMiles: '10.25',
      deadheadMiles: '1.50',
      price: '70.50',
    });
  });

  it('shows a corrected trip as not performed, and counts no old price', async () => {
    const id = await trip('2026-01-10', 10);
    await owner
      .post(path(`trips/${id}/correct`))
      .send({ from: 'COMPLETED', to: 'CANCELLED', reason: 'Wrong day' })
      .expect(200);
    const report = await read('notPerformed');
    expect(rowsOf(report)).toMatchObject([
      {
        status: 'CANCELLED',
        reason: 'Wrong day',
        arrivedAt: null,
        waitMinutes: null,
        markedBy: 'Test Person',
        price: null,
      },
    ]);
    expect(named(report, report.totals).price).toBe('0.00');
    expect(rowsOf(await read('trips'))[0]).toMatchObject({ isCorrected: true, price: null });
  });

  it('adds up drivers and revenue exactly', async () => {
    await trip('2026-01-10', 0.1);
    await trip('2026-01-10', 0.2);
    await trip('2026-01-12', 9.7, { driverId: null });
    await trip('2026-01-12', null);
    await add('runs', {
      name: 'Morning',
      serviceDate: '2026-01-10',
      driverId: ids.driver,
      startTime: '22:00',
      endTime: '02:30',
      attendants: 0,
      status: 'FINISHED',
    });

    const drivers = await read('drivers');
    expect(rowsOf(drivers)).toMatchObject([
      { driver: 'Dan Driver', runs: 1, completed: 3, loadedMiles: '0.30', revenue: '100.60' },
      { driver: null, runs: 0, completed: 1, loadedMiles: '9.70', revenue: '69.40' },
    ]);
    expect(named(drivers, drivers.totals)).toMatchObject({
      completed: 4,
      loadedMiles: '10.00',
      revenue: '170.00',
      revenuePerMile: '17.00',
    });
    expect(rowsOf(await read('runs'))).toMatchObject([
      { run: 'Morning', driver: 'Dan Driver', plannedHours: '4.50', trips: 0, revenue: '0.00' },
    ]);
    expect(rowsOf(await read('revenue'))).toMatchObject([
      { payer: 'Golden Plan', trips: 4, withoutPrice: 1, revenue: '170.00' },
    ]);
    expect(rowsOf(await read('revenue', `${PERIOD}&groupBy=day`))).toMatchObject([
      { day: '2026-01-10', trips: 2, revenue: '100.60' },
      { day: '2026-01-12', trips: 2, revenue: '69.40' },
    ]);
  });

  it('lists vehicles and members without medical or private notes', async () => {
    expect(rowsOf(await read('vehicles'))).toMatchObject([
      { fleetNumber: 'V-1', hasLift: true, status: 'ACTIVE' },
    ]);
    const members = await read('members', `${PERIOD}&all=true`);
    expect(rowsOf(members)).toMatchObject([{ lastName: 'Stone', firstName: 'Rose' }]);
    expect(JSON.stringify(members)).not.toMatch(/Secret|Private|protected/);
    const events = await api.client.auditEvent.findMany({
      where: { companyId, entityType: 'report' },
      orderBy: { id: 'asc' },
    });
    expect(events).toMatchObject([
      { action: 'READ', after: { report: 'vehicles', exported: false } },
      { action: 'READ', after: { report: 'members', exported: true, count: 1 } },
    ]);
  });

  it('shows 100 rows on the page and all rows in the file', async () => {
    await api.client.run.createMany({
      data: Array.from({ length: 103 }, (_, index) => ({
        companyId,
        name: `Run ${index}`,
        serviceDate: new Date('2026-01-05'),
        startTime: '08:00',
        endTime: '09:00',
        attendants: 0,
        status: 'PLANNED',
      })),
    });
    const page = await read('runs');
    expect(page).toMatchObject({ count: 103 });
    expect(page.rows).toHaveLength(100);
    expect(named(page, page.totals).plannedHours).toBe('103.00');
    expect((await read('runs', `${PERIOD}&all=true`)).rows).toHaveLength(103);
  });

  it('checks the period and the rights, and hides money', async () => {
    for (const query of ['from=2026-01-02&to=2026-01-01', 'from=2026-01-01&to=2026-04-03']) {
      const response = await owner.get(path(`reports/trips?${query}`)).expect(400);
      expect(response.body).toHaveProperty(['error', 'fields', 'to']);
    }
    await read('trips', 'from=2026-01-01&to=2026-04-02');
    await owner.get(path(`reports/unknown?${PERIOD}`)).expect(400);

    await trip('2026-01-10', 10);
    const reader = await employee(['reports:view', 'trips:view', 'drivers:view']);
    const trips = await read('trips', PERIOD, reader);
    expect(trips.withoutPrice).toBeNull();
    expect(trips.columns.map(({ name }) => name)).not.toContain('price');
    expect(rowsOf(await read('drivers', PERIOD, reader))[0]).not.toHaveProperty('revenue');
    for (const name of ['revenue', 'members', 'runs', 'vehicles']) {
      await reader.get(path(`reports/${name}?${PERIOD}`)).expect(403);
    }
    const dispatcher = await employee(['trips:edit', 'invoices:view']);
    await dispatcher.get(path(`reports/trips?${PERIOD}`)).expect(403);

    const other = await api.createCompany(`foreign-reports-${companyNumber}`);
    const stranger = await api.join(other.token);
    const foreign = await stranger.get(path(`reports/trips?${PERIOD}`, other.companyId));
    expect(reportSchema.parse(foreign.body).count).toBe(0);
    await stranger.get(path(`reports/trips?${PERIOD}`)).expect(404);
  });
});
