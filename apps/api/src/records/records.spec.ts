import {
  auditPageSchema,
  createdInvitationSchema,
  openedRecordSchema,
  overviewSchema,
  RECORD_KINDS,
  recordOptionsSchema,
  recordPageSchema,
  recordSchema,
  type RecordItem,
  type RecordKind,
} from '@armoosa/contracts';
import { arrangeBoxes, type Permission } from '@armoosa/domain';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  EXACT_RATES,
  NO_AMBULANCE,
  NO_CLAIMS,
  startTestApi,
  type Browser,
  type TestApi,
} from '../testing.js';

const today = new Date().toISOString().slice(0, 10);
const yearFrom = (years: number) => {
  const date = new Date();
  date.setUTCFullYear(date.getUTCFullYear() + years);
  return date.toISOString().slice(0, 10);
};

describe('records', () => {
  let api: TestApi;
  let owner: Browser;
  let companyId: string;
  let otherOwner: Browser;
  let otherCompanyId: string;
  const saved = {} as Record<RecordKind, RecordItem>;

  const path = (kind: RecordKind, rest = '', company = companyId) =>
    `/api/v1/companies/${company}/records/${kind}${rest}`;
  const id = (kind: RecordKind) => saved[kind].id;

  /** A correct example of every kind. Later ones point to earlier ones. */
  const examples: Record<RecordKind, () => Record<string, unknown>> = {
    levelsOfService: () => ({
      name: 'Wheelchair',
      code: 'WC',
      positionType: 'WHEELCHAIR',
      capacityUnits: 1,
      requiresLift: true,
      isAmbulance: false,
      requiresAttendant: false,
      maxWeightLb: 400,
      sortOrder: 2,
      status: 'ACTIVE',
    }),
    noShowReasons: () => ({
      code: 'NOT_THERE',
      label: 'Not at the pickup',
      billable: true,
      sortOrder: 1,
      status: 'ACTIVE',
    }),
    facilities: () => ({
      name: 'North Dialysis',
      type: 'DIALYSIS',
      street: '1 Main St',
      city: 'Glendale',
      state: 'ca',
      zip: '91201',
      phone: '(818) 555-0100',
      status: 'ACTIVE',
    }),
    garages: () => ({ name: 'Main garage', type: 'GARAGE', spaces: 12 }),
    vehicleGroups: () => ({ name: 'Vans', color: '#0f6b4f' }),
    vehicles: () => ({
      fleetNumber: '101',
      plate: '8abc123',
      vin: '1FTBW3XM6KKA12345',
      ambulatorySeats: 4,
      wheelchairPositions: 2,
      stretcherPositions: 0,
      hasLift: true,
      groupId: id('vehicleGroups'),
      garageId: id('garages'),
      fuelType: 'GASOLINE',
      insuranceExpiresOn: yearFrom(1),
      status: 'ACTIVE',
    }),
    vehicleConfigurations: () => ({
      vehicleId: id('vehicles'),
      name: 'Two chairs',
      ambulatorySeats: 2,
      wheelchairPositions: 2,
      stretcherPositions: 0,
      maxOccupancy: 4,
    }),
    drivers: () => ({
      firstName: 'Aram',
      lastName: 'Sargsyan',
      phone: '818 555 0101',
      email: 'Aram@Example.com',
      licenseExpiresOn: yearFrom(2),
      homeGarageId: id('garages'),
      usualVehicleId: id('vehicles'),
      urgentButton: true,
      status: 'ACTIVE',
    }),
    driverCredentials: () => ({
      driverId: id('drivers'),
      type: 'CPR_FIRST_AID',
      issuedOn: yearFrom(-1),
      expiresOn: yearFrom(1),
    }),
    rateSchedules: () => ({
      name: 'Standard',
      baseFare: '50.00',
      perLoadedMile: '3.26',
      perDeadheadMile: '0',
      minimumFare: '0',
      freeWaitMinutes: 10,
      perWaitMinute: '0.50',
      noShowFee: '25',
      lateCancelFee: '25',
      escortFee: '10',
      ...EXACT_RATES,
      status: 'ACTIVE',
    }),
    payers: () => ({
      name: 'State Medicaid',
      type: 'MEDICAID',
      requiresAuthorization: true,
      rateScheduleId: id('rateSchedules'),
      paysNoShow: true,
      noShowWaitFrom: 'WINDOW_OPEN',
      noShowLateGraceMinutes: 0,
      noShowEvidence: 'LOCATION',
      noShowWithoutArrival: 'NEVER',
      ...NO_CLAIMS,
      status: 'ACTIVE',
    }),
    levelRates: () => ({
      payerId: id('payers'),
      levelOfServiceId: id('levelsOfService'),
      rateScheduleId: id('rateSchedules'),
    }),
    members: () => ({
      firstName: 'Mary',
      lastName: 'Stone',
      memberNumber: 'M-1',
      birthDate: '1950-02-03',
      sex: 'FEMALE',
      levelOfServiceId: id('levelsOfService'),
      homeFacilityId: id('facilities'),
      payerId: id('payers'),
      requiresAttendant: false,
      escorts: 0,
      careAttendants: 1,
      alert: 'Call before arrival',
      medicalNotes: 'Kidney disease',
      status: 'ACTIVE',
    }),
    authorizations: () => ({
      ...NO_AMBULANCE,
      memberId: id('members'),
      payerId: id('payers'),
      number: 'AUTH-1',
      validFrom: today,
      validTo: yearFrom(1),
      tripsAuthorized: 12,
      diagnosisCodes: 'N18.6',
    }),
    maintenance: () => ({
      vehicleId: id('vehicles'),
      doneOn: today,
      service: 'Oil change',
      cost: '89.90',
    }),
    fuel: () => ({
      vehicleId: id('vehicles'),
      driverId: id('drivers'),
      filledOn: today,
      gallons: '18.250',
      cost: '84.12',
    }),
    incidents: () => ({
      happenedOn: today,
      vehicleId: id('vehicles'),
      type: 'VEHICLE_DAMAGE',
      severity: 'LOW',
      description: 'Broken mirror',
      status: 'OPEN',
    }),
    units: () => ({
      number: '12',
      driverId: id('drivers'),
      vehicleId: id('vehicles'),
      garageId: id('garages'),
      status: 'ACTIVE',
    }),
    runs: () => ({
      name: 'Morning 1',
      serviceDate: today,
      startTime: '06:00',
      endTime: '14:00',
      unitId: id('units'),
      driverId: id('drivers'),
      vehicleId: id('vehicles'),
      attendants: 0,
      status: 'PLANNED',
    }),
    standingOrders: () => ({
      memberId: id('members'),
      weekdays: ['MON', 'WED', 'FRI'],
      validFrom: today,
      pickupTime: '09:00',
      appointmentTime: '10:00',
      returnTrip: 'WILL_CALL',
      pickupAddress: '1 Main St, Glendale',
      dropoffFacilityId: id('facilities'),
      dropoffAddress: '2 Oak Ave, Burbank',
      levelOfServiceId: id('levelsOfService'),
      payerId: id('payers'),
      authorizationId: id('authorizations'),
      escorts: 0,
      careAttendants: 0,
      notes: 'Ring twice',
      status: 'ACTIVE',
    }),
    runSchedules: () => ({
      name: 'Morning',
      creation: 'MANUAL',
      weekdays: ['TUE', 'THU'],
      startTime: '06:00',
      endTime: '14:00',
      validFrom: today,
      unitId: id('units'),
      driverId: id('drivers'),
      vehicleId: id('vehicles'),
      attendants: 0,
      status: 'ACTIVE',
    }),
    expenses: () => ({ spentOn: today, category: 'TOLLS', amount: '12.5' }),
  };

  beforeAll(async () => {
    api = await startTestApi();
    const own = await api.createCompany('own');
    const other = await api.createCompany('other');
    companyId = own.companyId;
    otherCompanyId = other.companyId;
    owner = await api.join(own.token);
    otherOwner = await api.join(other.token);

    for (const kind of RECORD_KINDS) {
      const response = await owner.post(path(kind)).send(examples[kind]());
      expect(response.status, `${kind}: ${JSON.stringify(response.body)}`).toBe(201);
      saved[kind] = recordSchema.parse(response.body);
    }
  });

  afterAll(async () => {
    await api.close();
  });

  async function employee(permissions: Permission[]): Promise<Browser> {
    const response = await owner.post(`/api/v1/companies/${companyId}/team/invitations`).send({
      email: `${crypto.randomUUID()}@example.com`,
      firstName: 'New',
      lastName: 'Person',
      role: 'EMPLOYEE',
      permissions,
    });
    return api.join(createdInvitationSchema.parse(response.body).token);
  }

  it.each(RECORD_KINDS)('opens, lists, saves and protects %s', async (kind) => {
    const opened = openedRecordSchema.parse((await owner.get(path(kind, `/${id(kind)}`))).body);
    expect(opened.item).toEqual(saved[kind]);

    const page = recordPageSchema.parse((await owner.get(path(kind))).body);
    expect(page.total).toBe(1);
    expect(page.items[0]?.id).toBe(id(kind));

    // What the form receives can be sent back without any change.
    const { id: ownId, ...fields } = opened.item;
    expect(ownId).toBe(id(kind));
    const again = await owner
      .put(path(kind, `/${id(kind)}`))
      .send(fields)
      .expect(200);
    expect(again.body).toEqual(saved[kind]);

    // Another company can neither read, change nor delete it.
    const foreign = path(kind, `/${id(kind)}`, otherCompanyId);
    await otherOwner.get(foreign).expect(404);
    await otherOwner
      .put(foreign)
      .send(fields)
      .expect((response) => {
        expect([400, 404]).toContain(response.status);
      });
    await otherOwner.delete(foreign).expect(404);
    await otherOwner.get(path(kind)).expect(404);
    const otherPage = await otherOwner.get(path(kind, '', otherCompanyId)).expect(200);
    expect(recordPageSchema.parse(otherPage.body).total).toBe(0);
  });

  it('cleans values while saving', () => {
    expect(saved.facilities).toMatchObject({ phone: '8185550100', state: 'CA' });
    expect(saved.vehicles).toMatchObject({ plate: '8ABC123' });
    expect(saved.drivers).toMatchObject({ email: 'aram@example.com' });
    expect(saved.rateSchedules).toMatchObject({ perLoadedMile: '3.26' });
  });

  it('shows names instead of ids', async () => {
    const page = recordPageSchema.parse((await owner.get(path('vehicles'))).body);
    expect(Object.values(page.names).sort()).toEqual(['Main garage', 'Vans']);
  });

  it('finds records by several words, also in connected records', async () => {
    const total = async (kind: RecordKind, search: string) => {
      const response = await owner.get(path(kind)).query({ search }).expect(200);
      return recordPageSchema.parse(response.body).total;
    };
    expect(await total('members', 'stone MARY')).toBe(1);
    expect(await total('members', 'stone john')).toBe(0);
    expect(await total('maintenance', 'oil 101')).toBe(1);
    expect(await total('members', "'; DROP TABLE member; --")).toBe(0);
  });

  it('offers only active records in forms', async () => {
    const options = async () =>
      recordOptionsSchema.parse((await owner.get(path('noShowReasons', '/options'))).body);
    expect(await options()).toEqual([{ id: id('noShowReasons'), name: 'Not at the pickup' }]);

    const url = path('noShowReasons', `/${id('noShowReasons')}`);
    await owner
      .put(url)
      .send({ ...examples.noShowReasons(), status: 'INACTIVE' })
      .expect(200);
    expect(await options()).toEqual([]);
    const list = async (query: string) =>
      recordPageSchema.parse((await owner.get(path('noShowReasons', `?${query}`))).body);
    expect(await list('')).toMatchObject({ total: 1, hidden: 0 });
    expect(await list('retired=HIDE')).toMatchObject({ total: 0, hidden: 1, items: [] });
    expect(await list('retired=HIDE&search=nothing')).toMatchObject({ total: 0, hidden: 0 });
    expect(await list('retired=HIDE&status=INACTIVE')).toMatchObject({ total: 1, hidden: 0 });
    await owner.put(url).send(examples.noShowReasons()).expect(200);
  });

  it('refuses a connection to another company', async () => {
    const foreign = await otherOwner
      .post(path('garages', '', otherCompanyId))
      .send(examples.garages())
      .expect(201);
    const response = await owner
      .post(path('vehicles'))
      .send({
        ...examples.vehicles(),
        fleetNumber: '102',
        plate: 'X1',
        garageId: recordSchema.parse(foreign.body).id,
      })
      .expect(400);
    expect(response.body).toMatchObject({ error: { fields: { garageId: 'unknown_reference' } } });
  });

  it('names the field that must be unique', async () => {
    const response = await owner
      .post(path('vehicles'))
      .send({ ...examples.vehicles(), fleetNumber: '103' })
      .expect(409);
    expect(response.body).toMatchObject({
      error: { code: 'already_exists', fields: { plate: 'taken' } },
    });
  });

  it('does not delete a record that others use', async () => {
    const response = await owner.delete(path('garages', `/${id('garages')}`)).expect(409);
    expect(response.body).toMatchObject({ error: { code: 'in_use' } });
  });

  it('deletes an unused record and remembers what it was', async () => {
    const created = await owner.post(path('expenses')).send(examples.expenses()).expect(201);
    const { id: expenseId } = recordSchema.parse(created.body);
    await owner.delete(path('expenses', `/${expenseId}`)).expect(204);
    await owner.get(path('expenses', `/${expenseId}`)).expect(404);

    const event = await api.client.auditEvent.findFirstOrThrow({
      where: { entityId: expenseId, action: 'DELETE' },
    });
    expect(event.before).toMatchObject({ category: 'TOLLS', amount: '12.5' });
  });

  it('does not overwrite what another person has just saved', async () => {
    const created = await owner
      .post(path('garages'))
      .send({ name: 'North garage', type: 'GARAGE', spaces: 4 })
      .expect(201);
    const { id: garageId } = recordSchema.parse(created.body);
    const open = async () =>
      openedRecordSchema.parse((await owner.get(path('garages', `/${garageId}`)).expect(200)).body);
    const save = (version: string, spaces: number) =>
      owner
        .put(path('garages', `/${garageId}`))
        .query({ version })
        .send({ name: 'North garage', type: 'GARAGE', spaces });

    const { version } = await open();
    await save(version, 5).expect(200);
    const refused = await save(version, 6).expect(409);
    expect(refused.body).toMatchObject({ error: { code: 'edited_meanwhile' } });

    const newest = await open();
    expect(newest.item.spaces).toBe(5);
    await save(newest.version, 6).expect(200);
  });

  it('checks view, edit and delete separately', async () => {
    const viewer = await employee(['vehicles:view']);
    await viewer.get(path('vehicles')).expect(200);
    await viewer.post(path('vehicles')).send(examples.vehicles()).expect(403);
    await viewer.delete(path('vehicles', `/${id('vehicles')}`)).expect(403);
    await viewer.get(path('members')).expect(403);
    await viewer.get(path('members', '/options')).expect(403);

    const editor = await employee(['vehicles:edit']);
    await editor.delete(path('vehicles', `/${id('vehicles')}`)).expect(403);
  });

  it('shows in the overview only what the person may see', async () => {
    const overview = async (browser: Browser) => {
      const response = await browser.get(`/api/v1/companies/${companyId}/overview`).expect(200);
      return overviewSchema.parse(response.body);
    };
    await owner
      .put(path('drivers', `/${id('drivers')}`))
      .send({ ...examples.drivers(), licenseExpiresOn: '2020-01-31' })
      .expect(200);

    const all = await overview(owner);
    expect(all).toMatchObject({ activeMembers: 1, activeDrivers: 1, openIncidents: 1 });
    expect(all.deadlines).toMatchObject([{ field: 'licenseExpiresOn', date: '2020-01-31' }]);
    const { boxes, ...rest } = await overview(await employee(['vehicles:view']));
    expect(rest).toEqual({
      activeVehicles: 1,
      // The example run is today.
      vehiclesToday: 1,
      openDefects: 0,
      deadlines: [],
    });
    expect(boxes).toEqual(arrangeBoxes([]));
    await owner.put(path('drivers', `/${id('drivers')}`)).send(examples.drivers());
  });

  describe('patient data', () => {
    it('encrypts medical notes and keeps them out of lists and history', async () => {
      const row = await api.client.member.findUniqueOrThrow({ where: { id: id('members') } });
      expect(row.medicalNotes).toMatch(/^v1\./);
      expect(saved.members.medicalNotes).toBe('Kidney disease');

      const list = await owner.get(path('members')).expect(200);
      expect(JSON.stringify(list.body)).not.toMatch(/medicalNotes|Kidney/);

      await owner
        .put(path('members', `/${id('members')}`))
        .send({ ...examples.members(), medicalNotes: 'Heart disease' })
        .expect(200);
      const event = await api.client.auditEvent.findFirstOrThrow({
        where: { entityId: id('members'), action: 'UPDATE' },
        orderBy: { id: 'desc' },
      });
      expect(event.after).toEqual({ medicalNotes: '[protected]' });
      const events = await api.client.auditEvent.findMany();
      expect(JSON.stringify(events)).not.toMatch(/Kidney|Heart|N18/);
    });

    it('records who opened a member', async () => {
      await owner.get(path('members', `/${id('members')}`)).expect(200);
      await api.openHistory(owner, companyId);
      const response = await owner.get(
        `/api/v1/companies/${companyId}/audit?action=READ&entityType=member`,
      );
      const { items } = auditPageSchema.parse(response.body);
      expect(items[0]).toMatchObject({ entityId: id('members'), actorName: 'Test Person' });
    });
  });

  it.each<[RecordKind, Record<string, unknown>, Record<string, string>]>([
    ['fuel', { gallons: '2600', cost: '12' }, { gallons: 'unlikely_amount' }],
    ['fuel', { gallons: '20', cost: '2' }, { cost: 'unlikely_price' }],
    ['fuel', { filledOn: yearFrom(1) }, { filledOn: 'future_date' }],
    ['maintenance', { doneOn: '1803-01-01' }, { doneOn: 'unlikely_date' }],
    ['drivers', { phone: 'call me' }, { phone: 'invalid_phone' }],
    ['vehicles', { vin: 'IOQ' }, { vin: 'invalid_vin' }],
    ['authorizations', { validTo: yearFrom(-1) }, { validTo: 'end_before_start' }],
    ['rateSchedules', { baseFare: '-5' }, { baseFare: 'invalid_format' }],
    ['members', { firstName: ' ' }, { firstName: 'missing' }],
  ])('refuses unlikely values in %s: %o', async (kind, change, fields) => {
    const response = await owner
      .post(path(kind))
      .send({ ...examples[kind](), ...change })
      .expect(400);
    expect(response.body).toMatchObject({ error: { fields } });
  });
});
