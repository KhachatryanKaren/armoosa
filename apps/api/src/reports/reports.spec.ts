import {
  adjustableSchema,
  createdInvoicesSchema,
  createdInvitationSchema,
  recordSchema,
  reportSchema,
  tripSchema,
  type RecordKind,
  type Report,
  type ReportCell,
} from '@armoosa/contracts';
import { toLocal, type Permission, type ReportName } from '@armoosa/domain';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { EXACT_RATES, NO_CLAIMS, startTestApi, type Browser, type TestApi } from '../testing.js';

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
      isAmbulance: false,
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
      ...EXACT_RATES,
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
      ...NO_CLAIMS,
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

  it('shows an adjusted figure next to the calculated one until it is taken back', async () => {
    const id = await trip('2026-01-10', 10);
    const unpriced = await trip('2026-01-11', null);
    const adjust = (body: object, by = owner) =>
      by
        .post(path('reports/adjustments'))
        .send({ report: 'trips', targetId: id, reason: 'Wrong meter', ...body });
    const codeOf = (body: unknown) => (body as { error: { code: string } }).error.code;

    expect((await read('trips')).keys).toEqual([id, unpriced]);
    await adjust({ figure: 'loadedMiles', value: '12.5' }).expect(204);
    await adjust({ targetId: unpriced, figure: 'revenue', value: '30' }).expect(204);
    expect(codeOf((await adjust({ figure: 'loadedMiles', value: '13' }).expect(409)).body)).toBe(
      'adjustment_exists',
    );
    for (const [body, field] of [
      [{ figure: 'revenue', value: '70.00' }, 'value'],
      [{ figure: 'deadheadMiles', value: '2001' }, 'value'],
      [{ figure: 'plannedHours', value: '5' }, 'figure'],
      [{ figure: 'revenue', value: '71', reason: ' ' }, 'reason'],
    ] as const) {
      expect((await adjust(body).expect(400)).body).toHaveProperty(['error', 'fields', field]);
    }

    const trips = await read('trips');
    expect(rowsOf(trips)).toMatchObject([
      {
        loadedMiles: '10.00',
        loadedMilesAdjusted: '12.50',
        price: '70.00',
        priceAdjusted: '70.00',
      },
      { loadedMiles: null, loadedMilesAdjusted: null, price: null, priceAdjusted: '30.00' },
    ]);
    expect(named(trips, trips.totals)).toMatchObject({
      loadedMiles: '10.00',
      loadedMilesAdjusted: '12.50',
      price: '70.00',
      priceAdjusted: '100.00',
    });
    expect(rowsOf(trips)[0]).not.toHaveProperty('deadheadMilesAdjusted');
    for (const name of ['drivers', 'revenue'] as const) {
      const report = await read(name);
      expect(named(report, report.totals)).toMatchObject({
        revenue: '70.00',
        revenueAdjusted: '100.00',
        revenuePerMile: '7.00',
        revenuePerMileAdjusted: '8.00',
      });
    }

    const [entry] = await api.client.reportAdjustment.findMany({
      where: { companyId, tripId: id },
    });
    const reverse = () =>
      owner
        .post(path(`reports/adjustments/${entry?.id ?? ''}/reverse`))
        .send({ reason: 'It was right' });
    await reverse().expect(204);
    expect(codeOf((await reverse().expect(409)).body)).toBe('adjustment_reversed');
    expect(rowsOf(await read('trips'))[0]).not.toHaveProperty('loadedMilesAdjusted');
    expect(rowsOf(await read('adjustments'))).toMatchObject([
      { figure: 'revenue', calculated: null, adjusted: '30.00', reversedBy: null },
      {
        day: '2026-01-10',
        figure: 'loadedMiles',
        calculated: '10.00',
        adjusted: '12.50',
        reason: 'Wrong meter',
        reversalReason: 'It was right',
      },
    ]);
    await adjust({ figure: 'loadedMiles', value: '11' }).expect(204);
    // In a transaction, because the in-memory server closes the connection after a failed single query.
    await expect(
      api.client.$transaction((tx) =>
        tx.reportAdjustment.updateMany({ where: { companyId }, data: { reason: 'x' } }),
      ),
    ).rejects.toThrow(/append-only/);
  });

  it('narrows a report, and its totals, cards and adjustments, to the filters', async () => {
    const other = {
      driverId: await add('drivers', {
        firstName: 'Eve',
        lastName: 'Other',
        urgentButton: false,
        status: 'INACTIVE',
      }),
    };
    const first = await trip('2026-01-10', 10);
    const second = await trip('2026-01-11', 20, other);
    for (const [targetId, value] of [
      [first, '12'],
      [second, '25'],
    ] as const) {
      const body = { report: 'trips', targetId, figure: 'loadedMiles', value, reason: 'Meter' };
      await owner.post(path('reports/adjustments')).send(body).expect(204);
    }

    const ofEve = `${PERIOD}&driverId=${other.driverId}`;
    const trips = await read('trips', ofEve);
    expect(trips.keys).toEqual([second]);
    expect(named(trips, trips.totals)).toMatchObject({
      loadedMiles: '20.00',
      loadedMilesAdjusted: '25.00',
      price: '90.00',
    });
    expect(trips.cards).toEqual([
      { name: 'trips', type: 'number', value: 1 },
      { name: 'completed', type: 'number', value: 1 },
      { name: 'notPerformed', type: 'number', value: 0 },
      { name: 'revenue', type: 'money', value: '90.00' },
      // The corrected one, like the last column of the figure.
      { name: 'loadedMiles', type: 'decimal', value: '25.00' },
    ]);
    const revenue = await read('revenue', ofEve);
    expect(named(revenue, revenue.totals)).toMatchObject({
      trips: 1,
      loadedMilesAdjusted: '25.00',
    });
    expect((await read('drivers', ofEve)).count).toBe(1);
    expect((await read('trips', `${PERIOD}&status=NO_SHOW`)).count).toBe(0);
    expect((await read('notPerformed', `${PERIOD}&status=NO_SHOW`)).count).toBe(0);
    expect((await read('members', `${PERIOD}&status=ACTIVE`)).count).toBe(1);
    expect((await read('members', `${PERIOD}&payerId=${ids.payer}`)).count).toBe(0);
    expect((await read('vehicles', `${PERIOD}&status=RETIRED`)).count).toBe(0);

    for (const [name, query, field] of [
      ['trips', 'status=ACTIVE', 'status'],
      ['members', `driverId=${ids.driver}`, 'driverId'],
      ['unpaid', 'status=COMPLETED', 'status'],
    ] as const) {
      const response = await owner.get(path(`reports/${name}?${PERIOD}&${query}`)).expect(400);
      expect(response.body).toHaveProperty(['error', 'fields', field]);
    }

    const options = async (query: string) =>
      (await owner.get(path(`records/drivers/options?search=eve${query}`)).expect(200))
        .body as unknown;
    expect(await options('')).toEqual([]);
    expect(await options('&withRetired=true')).toMatchObject([{ id: other.driverId }]);
  });

  it('filters by the name of a run, with the driver and status of the run', async () => {
    const run = (name: string, serviceDate: string, change: object = {}) =>
      add('runs', {
        name,
        serviceDate,
        startTime: '08:00',
        endTime: '12:00',
        driverId: ids.driver,
        vehicleId: ids.vehicle,
        attendants: 0,
        status: 'PLANNED',
        ...change,
      });
    const north = await run('North', '2026-01-10');
    await run('North', '2026-01-11', { driverId: null });
    await run('South', '2026-01-11', { status: 'CANCELLED' });
    const adjustment = { report: 'runs', targetId: north, figure: 'plannedHours' };
    const body = { ...adjustment, value: '5', reason: 'Stayed longer' };
    await owner.post(path('reports/adjustments')).send(body).expect(204);

    const names = (query: string, by = owner) => by.get(path(`reports/run-names?${query}`));
    expect((await names(PERIOD).expect(200)).body).toEqual(['North', 'South']);
    expect((await names('from=2026-02-01&to=2026-02-02').expect(200)).body).toEqual([]);
    await names(PERIOD, await employee(['reports:view', 'trips:view'])).expect(403);

    const hoursOf = async (query: string) => {
      const report = await read('runs', `${PERIOD}&${query}`);
      const { plannedHours, plannedHoursAdjusted } = named(report, report.totals);
      return [report.count, plannedHours, plannedHoursAdjusted];
    };
    expect(await hoursOf('run=North')).toEqual([2, '8.00', '9.00']);
    expect(await hoursOf(`run=North&driverId=${ids.driver}`)).toEqual([1, '4.00', '5.00']);
    expect(await hoursOf('status=CANCELLED')).toEqual([1, '4.00', undefined]);
    expect((await read('trips', `${PERIOD}&run=North`)).count).toBe(0);
    expect((await read('speed', `${PERIOD}&run=North&driverId=${ids.driver}`)).rows).toEqual([]);
    expect((await read('onTime', `${PERIOD}&run=North&status=NO_SHOW`)).count).toBe(0);
  });

  it('adjusts the hours of a run, with the rights for it', async () => {
    const runId = await add('runs', {
      name: 'Morning',
      serviceDate: '2026-01-10',
      startTime: '08:00',
      endTime: '12:00',
      attendants: 0,
      status: 'FINISHED',
    });
    const tripId = await trip('2026-01-10', 10);
    const body = {
      report: 'runs',
      targetId: runId,
      figure: 'plannedHours',
      value: '5',
      reason: 'x',
    };
    const post = (by: Browser, change: object = {}, company = companyId) =>
      by.post(path('reports/adjustments', company)).send({ ...body, ...change });
    const reader = await employee(['reports:view', 'runs:view', 'trips:view']);
    await post(reader).expect(403);
    const editor = await employee(['reports:view', 'runs:view', 'reportAdjustments:edit']);
    await post(editor, { report: 'trips', targetId: tripId, figure: 'loadedMiles' }).expect(403);
    const noMoney = await employee(['reports:view', 'trips:view', 'reportAdjustments:edit']);
    await post(noMoney, { report: 'trips', targetId: tripId, figure: 'revenue' }).expect(403);
    const figures = await noMoney.get(path(`reports/adjustable/trips/${tripId}`)).expect(200);
    expect(adjustableSchema.parse(figures.body).map(({ figure }) => figure)).toEqual([
      'loadedMiles',
      'deadheadMiles',
    ]);

    await post(editor).expect(204);
    const runs = await read('runs');
    expect(rowsOf(runs)).toMatchObject([{ plannedHours: '4.00', plannedHoursAdjusted: '5.00' }]);
    expect(named(runs, runs.totals).plannedHoursAdjusted).toBe('5.00');
    // Somebody without access to runs does not see them in the list either.
    expect((await read('adjustments', PERIOD, noMoney)).count).toBe(0);

    const other = await api.createCompany(`foreign-adjust-${companyNumber}`);
    const stranger = await api.join(other.token);
    await post(stranger, {}, other.companyId).expect(404);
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

  describe('unpaid money', () => {
    /** Sends an invoice for everything that the payer has not got yet. */
    async function invoice(payerId: string, expectedTotal: string, daysLate: number) {
      const created = await owner
        .post(path('invoices'))
        .send({ payerId, from: '2026-01-01', to: '2026-01-31', termDays: 30, note: '' })
        .expect(201);
      const [id = ''] = createdInvoicesSchema.parse(created.body).ids;
      await owner
        .post(path(`invoices/${id}/issue`))
        .send({ expectedTotal })
        .expect(204);
      const { timezone } = await api.client.companySettings.findUniqueOrThrow({
        where: { companyId },
      });
      const today = Date.parse(toLocal(new Date(), timezone).day);
      await api.client.invoice.update({
        where: { id },
        data: { dueOn: new Date(today - daysLate * 86_400_000) },
      });
      return id;
    }

    it('shows who owes how much, how late it is, and what nobody has billed', async () => {
      const privatePayer = await add('payers', {
        name: 'Private clients',
        type: 'PRIVATE_PAY',
        requiresAuthorization: false,
        rateScheduleId: ids.rate,
        paysNoShow: false,
        noShowWaitFrom: 'ARRIVAL',
        noShowLateGraceMinutes: 0,
        noShowEvidence: 'NONE',
        noShowWithoutArrival: 'NEVER',
        ...NO_CLAIMS,
        status: 'ACTIVE',
      });
      await trip('2026-01-10', 10);
      const late = await invoice(ids.payer, '70.00', 31);
      await owner
        .post(path(`invoices/${late}/payments`))
        .send({ paidOn: '2026-02-01', amount: '20.00', method: 'CHECK', reference: '' })
        .expect(204);
      await trip('2026-01-11', 5);
      await invoice(ids.payer, '60.00', 0);
      await trip('2026-01-12', 1);
      await trip('2026-01-13', null);
      await trip('2026-01-14', 25, { payerId: privatePayer });
      await invoice(privatePayer, '100.00', 91);
      await trip('2026-01-15', 3, { payerId: privatePayer });

      const report = await read('unpaid');
      const none = { notDue: null, late30: null, late60: null, late90: null, lateMore: null };
      expect(rowsOf(report)).toEqual([
        {
          payer: 'Golden Plan',
          passenger: null,
          owed: '110.00',
          ...none,
          notDue: '60.00',
          late60: '50.00',
          toBill: '52.00',
          withoutPrice: 1,
        },
        {
          payer: 'Private clients',
          passenger: 'Rose Stone',
          owed: '100.00',
          ...none,
          lateMore: '100.00',
          toBill: '56.00',
          withoutPrice: null,
        },
      ]);
      expect(named(report, report.totals)).toMatchObject({ owed: '210.00', toBill: '108.00' });
      expect(report.withoutPrice).toBe(1);
    });

    it('is empty for a company that owes nobody an invoice, and closed without the right', async () => {
      expect((await read('unpaid')).rows).toEqual([]);
      const reader = await employee(['reports:view', 'trips:view']);
      await reader.get(path(`reports/unpaid?${PERIOD}`)).expect(403);
    });
  });

  it('measures how often the driver came in time', async () => {
    const at = (time: string) => new Date(`2026-01-10T${time}:00Z`);
    /** A trip from 9:00 to 9:15 with an appointment at 10:30, done as given. */
    const done = async (change: object, arrivals: object[] = [], payerId = ids.payer) => {
      const id = await trip('2026-01-10', null, { payerId });
      await api.client.trip.update({
        where: { id },
        data: {
          isOutside: false,
          pickupAt: at('09:00'),
          pickupUntil: at('09:15'),
          appointmentAt: at('10:30'),
          pickedUpAt: at('09:20'),
          droppedOffAt: at('10:30'),
          ...change,
        },
      });
      await api.client.tripEvent.createMany({
        data: arrivals.map((arrival) => ({
          companyId,
          tripId: id,
          fromStatus: 'EN_ROUTE' as const,
          toStatus: 'ARRIVED' as const,
          actorName: 'Dan Driver',
          ...arrival,
        })),
      });
    };
    await api.client.companySettings.update({
      where: { companyId },
      data: { onTimeToleranceMinutes: 10 },
    });
    const other = await add('payers', {
      name: 'Aid Broker',
      type: 'BROKER',
      requiresAuthorization: false,
      rateScheduleId: ids.rate,
      paysNoShow: false,
      noShowWaitFrom: 'ARRIVAL',
      noShowLateGraceMinutes: 0,
      noShowEvidence: 'NONE',
      noShowWithoutArrival: 'NEVER',
      ...NO_CLAIMS,
      status: 'ACTIVE',
    });
    // Within the tolerance, and at the appointment in the last minute.
    await done({ pickedUpAt: at('09:50') }, [{ happenedAt: at('09:25') }]);
    // A change of the driver at the door is not a second arrival.
    await done({ pickedUpAt: at('09:40') }, [
      { happenedAt: at('09:10') },
      { happenedAt: at('09:39'), fromStatus: 'ARRIVED' },
    ]);
    await done({ pickedUpAt: at('09:55'), droppedOffAt: at('10:41') }, [
      { happenedAt: at('09:45') },
    ]);
    // Nobody pressed "Arrived" before the passenger was in the vehicle.
    await done({ pickedUpAt: at('09:35'), appointmentAt: null }, [], other);
    await done({ pickedUpAt: null, droppedOffAt: null }, [], other);
    // Not counted: done outside, not finished.
    await done({ isOutside: true, pickedUpAt: at('12:00') });
    await done({ status: 'CANCELLED', pickedUpAt: at('12:00') });

    const report = await read('onTime');
    expect(rowsOf(report)).toEqual([
      {
        payer: 'Aid Broker',
        pickups: 1,
        onTime: 0,
        late: 1,
        onTimeShare: '0.00',
        averageDelay: 20,
        appointments: 0,
        lateArrivals: 0,
        withoutTime: 1,
      },
      {
        payer: 'Golden Plan',
        pickups: 3,
        onTime: 2,
        late: 1,
        onTimeShare: '66.67',
        averageDelay: 30,
        appointments: 3,
        lateArrivals: 1,
        withoutTime: 0,
      },
    ]);
    expect(named(report, report.totals)).toMatchObject({
      payer: null,
      pickups: 4,
      onTimeShare: '50.00',
      averageDelay: 25,
    });
    expect(rowsOf(await read('onTime', `${PERIOD}&groupBy=driver`))).toMatchObject([
      { driver: 'Dan Driver', pickups: 4 },
    ]);
    const late = await read('lateTrips');
    expect(late.count).toBe(2);
    expect(rowsOf(late)).toMatchObject([
      {
        payer: 'Golden Plan',
        passenger: 'Rose Stone',
        arrivedAt: '2026-01-10T09:45:00.000Z',
        pickupDelay: 30,
        appointmentDelay: 11,
      },
      { payer: 'Aid Broker', pickupDelay: 20, appointmentAt: null, appointmentDelay: null },
    ]);
    const reader = await employee(['reports:view', 'invoices:view']);
    await reader.get(path(`reports/onTime?${PERIOD}`)).expect(403);
  });

  it('lists the shifts with fast driving, by the limit of today', async () => {
    const shiftOn = async (serviceDate: string, speeds: (number | null)[]) => {
      const runId = await add('runs', {
        name: `Run ${serviceDate}`,
        serviceDate,
        driverId: ids.driver,
        vehicleId: ids.vehicle,
        startTime: '08:00',
        endTime: '16:00',
        attendants: 0,
        status: 'FINISHED',
      });
      const startedAt = new Date(`${serviceDate}T16:00:00Z`);
      const endedAt = new Date(startedAt.getTime() + 8 * 3_600_000);
      const shift = await api.client.driverShift.create({
        data: {
          companyId,
          runId,
          driverId: ids.driver,
          vehicleId: ids.vehicle,
          startedAt,
          endedAt,
        },
      });
      await api.client.driverPosition.createMany({
        data: speeds.map((speed, index) => ({
          companyId,
          shiftId: shift.id,
          id: randomUUID(),
          latitude: 34,
          longitude: -118,
          accuracy: 9,
          recordedAt: new Date(startedAt.getTime() + index * 60_000),
          speed,
        })),
      });
    };
    await shiftOn('2026-01-10', [20, 36.5, null, 40]);
    await shiftOn('2026-01-11', [30, 35.9]);
    await shiftOn('2026-01-12', [37]);
    await shiftOn('2026-02-01', [44]);

    const fast = { driver: 'Dan Driver', vehicle: 'V-1 ABC123', speedLimit: 80 };
    const report = await read('speed');
    expect(report.count).toBe(2);
    expect(rowsOf(report)).toEqual([
      { ...fast, day: '2026-01-12', run: 'Run 2026-01-12', topSpeed: 83, fastPositions: 1 },
      { ...fast, day: '2026-01-10', run: 'Run 2026-01-10', topSpeed: 89, fastPositions: 2 },
    ]);

    const change = (speedLimit: number) =>
      api.client.companySettings.update({ where: { companyId }, data: { speedLimit } });
    await change(85);
    expect(rowsOf(await read('speed'))).toMatchObject([{ day: '2026-01-10', fastPositions: 1 }]);
    await change(0);
    expect((await read('speed')).rows).toEqual([]);

    const reader = await employee(['reports:view', 'trips:view']);
    await reader.get(path(`reports/speed?${PERIOD}`)).expect(403);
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
