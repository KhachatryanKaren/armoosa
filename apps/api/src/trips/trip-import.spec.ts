import {
  createdInvitationSchema,
  openedRecordSchema,
  openedTripSchema,
  recordPageSchema,
  recordSchema,
  tripImportResultSchema,
  tripPageSchema,
  type RecordKind,
  type TripImportResult,
} from '@armoosa/contracts';
import type { Permission } from '@armoosa/domain';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { NO_AMBULANCE, NO_CLAIMS, startTestApi, type Browser, type TestApi } from '../testing.js';

const DAY = '2035-01-20';
const HOME = '1 Main St, Glendale, CA 91203';
const CLINIC = '2 Oak Ave, Burbank, CA 91502';

describe('a list of trips from a broker', () => {
  let api: TestApi;
  let owner: Browser;
  let companyId: string;
  let companyNumber = 0;
  let ids: Record<'walking' | 'wheelchair' | 'broker', string>;

  const path = (rest: string) => `/api/v1/companies/${companyId}/${rest}`;

  async function add(kind: RecordKind, fields: object): Promise<string> {
    const response = await owner.post(path(`records/${kind}`)).send(fields);
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    return recordSchema.parse(response.body).id;
  }
  const addMember = (change: object = {}) =>
    add('members', {
      firstName: 'Mary',
      lastName: 'Stone',
      sex: 'FEMALE',
      requiresAttendant: false,
      escorts: 0,
      careAttendants: 0,
      status: 'ACTIVE',
      ...change,
    });
  const addPayer = (name: string, change: object = {}) =>
    add('payers', {
      name,
      type: 'BROKER',
      requiresAuthorization: false,
      paysNoShow: false,
      noShowWaitFrom: 'ARRIVAL',
      noShowLateGraceMinutes: 0,
      noShowEvidence: 'NONE',
      noShowWithoutArrival: 'NEVER',
      ...NO_CLAIMS,
      status: 'ACTIVE',
      ...change,
    });

  const row = (change: object = {}) => ({
    payerTripNumber: 'B-100-A',
    isCancelled: false,
    serviceDate: DAY,
    willCall: false,
    pickupTime: '09:00',
    appointmentTime: '10:00',
    firstName: 'Mary',
    lastName: 'Stone',
    memberNumber: 'M-77',
    birthDate: '1950-02-03',
    phone: '(818) 555-0101',
    pickupAddress: HOME,
    dropoffAddress: CLINIC,
    levelOfServiceId: ids.walking,
    escorts: 0,
    careAttendants: 0,
    notes: 'Gate code 1234',
    ...change,
  });
  const back = (change: object = {}) =>
    row({
      payerTripNumber: 'B-100-B',
      willCall: true,
      pickupTime: null,
      appointmentTime: null,
      pickupAddress: CLINIC,
      dropoffAddress: HOME,
      ...change,
    });

  async function send(
    rows: object[],
    { save = true, by = owner, payerId = ids.broker } = {},
  ): Promise<TripImportResult> {
    const response = await by.post(path('trips/import')).send({ payerId, rows, save });
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    return tripImportResultSchema.parse(response.body);
  }
  const trips = async () =>
    tripPageSchema.parse((await owner.get(path('trips')).expect(200)).body).items;
  const members = async () =>
    recordPageSchema.parse((await owner.get(path('records/members')).expect(200)).body).items;
  const problemsOf = async (rows: object[]) =>
    (await send(rows, { save: false })).problems.map(({ fields }) => fields);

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
    const company = await api.createCompany(`lists-${companyNumber}`);
    companyId = company.companyId;
    owner = await api.join(company.token);
    const level = {
      capacityUnits: 1,
      requiresAttendant: false,
      isAmbulance: false,
      sortOrder: 0,
      status: 'ACTIVE',
    };
    ids = { walking: '', wheelchair: '', broker: '' };
    ids.walking = await add('levelsOfService', {
      ...level,
      name: 'Ambulatory',
      positionType: 'AMBULATORY',
      requiresLift: false,
    });
    ids.wheelchair = await add('levelsOfService', {
      ...level,
      name: 'Wheelchair',
      positionType: 'WHEELCHAIR',
      requiresLift: true,
    });
    ids.broker = await addPayer('Big Broker');
  });

  it('adds trips and a new passenger together', async () => {
    const checked = await send([row(), back()], { save: false });
    expect(checked).toEqual({
      saved: 0,
      problems: [],
      passengers: [{ row: 0, savedAs: null }],
    });
    expect(await trips()).toEqual([]);

    expect(await send([row(), back()])).toMatchObject({ saved: 2, problems: [] });
    const [there, way, ...others] = await trips();
    expect(others).toEqual([]);
    expect(there).toMatchObject({
      number: 1,
      status: 'SCHEDULED',
      memberName: 'Mary Stone',
      payerName: 'Big Broker',
      payerTripNumber: 'B-100-A',
      // 09:00 in Los Angeles.
      pickupAt: `${DAY}T17:00:00.000Z`,
      appointmentAt: `${DAY}T18:00:00.000Z`,
    });
    expect(way).toMatchObject({ number: 2, status: 'WILL_CALL', memberId: there?.memberId });

    const [member, ...more] = await members();
    expect(more).toEqual([]);
    expect(member).toMatchObject({ id: there?.memberId, firstName: 'Mary', memberNumber: 'M-77' });
    const opened = openedRecordSchema.parse(
      (await owner.get(path(`records/members/${member?.id}`)).expect(200)).body,
    );
    expect(opened.item).toMatchObject({
      birthDate: '1950-02-03',
      phone: '8185550101',
      levelOfServiceId: ids.walking,
      payerId: ids.broker,
    });

    const saved = await api.client.trip.findFirstOrThrow({ where: { companyId, number: 2 } });
    expect(saved.outboundTripId).toBe(there?.id);
    expect(saved.notes).toMatch(/^v1\./);
    const events = await api.client.auditEvent.findMany({ where: { companyId, action: 'CREATE' } });
    expect(events.map(({ entityType }) => entityType)).toEqual(
      expect.arrayContaining(['member', 'trip']),
    );
    expect(JSON.stringify(events)).not.toContain('Gate code');
  });

  it('finds saved passengers and says when only the name fits', async () => {
    const mary = await addMember({ memberNumber: 'm 77', levelOfServiceId: ids.wheelchair });
    const tom = await addMember({ firstName: 'Tom' });
    const result = await send([
      row({ levelOfServiceId: null }),
      row({ firstName: 'TOM', memberNumber: null, payerTripNumber: 'B-2', birthDate: null }),
    ]);
    expect(result).toEqual({
      saved: 2,
      problems: [],
      passengers: [{ row: 1, savedAs: 'Tom Stone' }],
    });
    expect(
      (await trips()).map(({ memberId, levelOfService }) => [memberId, levelOfService]),
    ).toEqual([
      [mary, 'Wheelchair'],
      [tom, 'Ambulatory'],
    ]);
    expect(await members()).toHaveLength(2);
  });

  it('never guesses between two passengers', async () => {
    await addMember({ memberNumber: 'M-1' });
    await addMember({ firstName: 'Ann' });
    await addMember({ firstName: 'Ann' });
    const ann = { firstName: 'Ann', memberNumber: null, birthDate: null, phone: null };
    expect(
      await problemsOf([
        row({ firstName: 'Tom', lastName: 'Hill', memberNumber: 'M-1' }),
        row(ann),
      ]),
    ).toEqual([{ memberNumber: 'other_passenger' }, { lastName: 'several_passengers' }]);
  });

  it('names what is wrong in each row and saves nothing then', async () => {
    const rows = [
      row(),
      row({ pickupTime: null, payerTripNumber: '2' }),
      row({ serviceDate: '2020-01-01', payerTripNumber: '3' }),
      row({ levelOfServiceId: null, payerTripNumber: '4' }),
      row({ pickupAddress: '', payerTripNumber: '5' }),
      row(),
      row({ isCancelled: true, pickupTime: '', payerTripNumber: '6' }),
    ];
    expect(await problemsOf(rows)).toEqual([
      { pickupTime: 'invalid_type' },
      { serviceDate: 'past_date' },
      { levelOfServiceId: 'missing' },
      { pickupAddress: 'missing' },
      { payerTripNumber: 'twice_in_table' },
      { isCancelled: 'cancelled_in_list' },
    ]);
    expect((await send(rows)).saved).toBe(0);
    expect(await trips()).toEqual([]);
    expect(await members()).toEqual([]);
  });

  it('compares a newer list with the saved trips', async () => {
    await send([row(), back()]);
    const rows = [
      row({ pickupAddress: HOME.toUpperCase() }),
      back(),
      row({ pickupTime: '08:30', appointmentTime: '09:30' }),
      row({ serviceDate: '2035-01-21' }),
      back({ dropoffAddress: '9 New St, Glendale' }),
      row({ isCancelled: true, pickupTime: null }),
    ];
    const changed = 'changed_at_payer';
    expect(await problemsOf([row({ payerMiles: '9' })])).toEqual([
      { payerTripNumber: 'already_saved' },
    ]);
    expect(await problemsOf(rows)).toEqual([
      { payerTripNumber: 'already_saved' },
      { payerTripNumber: 'already_saved' },
      { pickupTime: changed, appointmentTime: changed },
      { serviceDate: changed },
      { dropoffAddress: changed },
      { isCancelled: 'cancelled_at_payer' },
    ]);

    const [there] = await trips();
    const { input } = openedTripSchema.parse(
      (await owner.get(path(`trips/${there?.id}`)).expect(200)).body,
    );
    expect(input.payerTripNumber).toBe('B-100-A');
    await owner
      .post(path(`trips/${there?.id}/step`))
      .send({ from: 'SCHEDULED', to: 'CANCELLED' })
      .expect(200);
    expect(await problemsOf([row({ pickupTime: '08:30' }), row({ isCancelled: true })])).toEqual([
      { payerTripNumber: 'already_saved' },
      { isCancelled: 'cancelled_in_list' },
    ]);
  });

  it('keeps the miles of the payer', async () => {
    await send([row({ payerMiles: '8.4' })]);
    expect((await trips()).map(({ payerMiles }) => payerMiles)).toEqual(['8.40']);
    expect(
      await problemsOf([row({ payerMiles: '8.40' }), row({ payerMiles: '9' }), row()]),
    ).toEqual([
      { payerTripNumber: 'already_saved' },
      { payerMiles: 'changed_at_payer' },
      { payerTripNumber: 'already_saved' },
    ]);
  });

  it('understands one number for both ways, and lists without numbers', async () => {
    const both = { payerTripNumber: 'B-7' };
    expect((await send([row(both), back(both)])).saved).toBe(2);
    expect(await problemsOf([row(both), back(both)])).toEqual([
      { payerTripNumber: 'already_saved' },
      { payerTripNumber: 'already_saved' },
    ]);

    const none = { payerTripNumber: null, serviceDate: '2035-02-01' };
    expect((await send([row(none), back(none)])).saved).toBe(2);
    expect(await problemsOf([row(none), row({ ...none, pickupTime: '07:00' })])).toEqual([
      { pickupTime: 'already_saved' },
    ]);
    expect(
      await problemsOf([
        row({ ...none, serviceDate: DAY }),
        row({ ...none, pickupTime: '07:00' }),
        row({ ...none, pickupTime: '07:00' }),
      ]),
    ).toEqual([{ pickupTime: 'already_saved' }, { pickupTime: 'twice_in_table' }]);
  });

  it('uses the only valid authorization while it has trips left', async () => {
    const plan = await addPayer('Plan', { requiresAuthorization: true });
    const memberId = await addMember({ memberNumber: 'M-77' });
    const authorization = await add('authorizations', {
      ...NO_AMBULANCE,
      memberId,
      payerId: plan,
      number: 'A-1',
      validFrom: DAY,
      validTo: DAY,
      tripsAuthorized: 1,
    });
    await send([row(), back()], { payerId: plan });
    const saved = await api.client.trip.findMany({
      where: { companyId },
      orderBy: { number: 'asc' },
    });
    expect(saved.map(({ authorizationId }) => authorizationId)).toEqual([authorization, null]);
  });

  it('needs the right to add passengers only for new ones', async () => {
    const dispatcher = await employee(['trips:edit']);
    expect((await send([row()], { save: false, by: dispatcher })).problems).toEqual([
      { row: 0, fields: { lastName: 'new_passenger' } },
    ]);
    await addMember({ memberNumber: 'M-77' });
    expect((await send([row()], { by: dispatcher })).saved).toBe(1);

    const driver = await employee(['trips:view']);
    await driver
      .post(path('trips/import'))
      .send({ payerId: ids.broker, rows: [row()], save: false })
      .expect(403);
  });

  it('refuses a payer or a service of another company', async () => {
    const other = await api.createCompany(`foreign-list-${companyNumber}`);
    const stranger = await api.join(other.token);
    const response = await stranger
      .post(`/api/v1/companies/${other.companyId}/trips/import`)
      .send({ payerId: ids.broker, rows: [row()], save: true });
    expect(response.status).toBe(400);
    await owner
      .post(path('trips/import'))
      .send({
        payerId: ids.broker,
        rows: [row({ levelOfServiceId: crypto.randomUUID() })],
        save: true,
      })
      .expect(400);
    expect(await trips()).toEqual([]);
  });

  it('saves a large list at once', { timeout: 60_000 }, async () => {
    const rows = Array.from({ length: 700 }, (_, index) => [
      row({ payerTripNumber: `${index}-A`, memberNumber: `N-${index}`, lastName: `Stone${index}` }),
      back({
        payerTripNumber: `${index}-B`,
        memberNumber: `N-${index}`,
        lastName: `Stone${index}`,
      }),
    ]).flat();
    expect((await send(rows)).saved).toBe(1400);
    expect(
      await api.client.trip.count({ where: { companyId, outboundTripId: { not: null } } }),
    ).toBe(700);
  });
});
