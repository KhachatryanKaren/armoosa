import {
  createdInvitationSchema,
  importResultSchema,
  openedRecordSchema,
  recordPageSchema,
  recordSchema,
  type ImportResult,
  type RecordKind,
} from '@armoosa/contracts';
import type { Permission } from '@armoosa/domain';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { NO_AMBULANCE, NO_CLAIMS, startTestApi, type Browser, type TestApi } from '../testing.js';

const MEMBER = {
  firstName: 'Mary',
  lastName: 'Stone',
  sex: 'FEMALE',
  requiresAttendant: false,
  escorts: 0,
  careAttendants: 0,
  status: 'ACTIVE',
};
const VEHICLE = {
  ambulatorySeats: 4,
  wheelchairPositions: 1,
  stretcherPositions: 0,
  hasLift: true,
  fuelType: 'GASOLINE',
  status: 'ACTIVE',
};
const DRIVER = { firstName: 'Aram', lastName: 'Sargsyan', urgentButton: true, status: 'ACTIVE' };

describe('import', () => {
  let api: TestApi;
  let owner: Browser;
  let companyId: string;
  let companyNumber = 0;

  const path = (kind: RecordKind, rest = '') =>
    `/api/v1/companies/${companyId}/records/${kind}${rest}`;

  async function send(
    kind: RecordKind,
    rows: object[],
    save = true,
    by = owner,
  ): Promise<ImportResult> {
    const response = await by.post(path(kind, '/import')).send({ rows, save });
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    return importResultSchema.parse(response.body);
  }
  const list = async (kind: RecordKind) =>
    recordPageSchema.parse((await owner.get(path(kind)).expect(200)).body);
  async function add(kind: RecordKind, fields: object): Promise<string> {
    const response = await owner.post(path(kind)).send(fields);
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    return recordSchema.parse(response.body).id;
  }

  beforeAll(async () => {
    api = await startTestApi();
  });

  afterAll(async () => {
    await api.close();
  });

  beforeEach(async () => {
    companyNumber += 1;
    const company = await api.createCompany(`import-${companyNumber}`);
    companyId = company.companyId;
    owner = await api.join(company.token);
  });

  it('only checks at first, then saves every row with its history', async () => {
    const rows = [
      { ...MEMBER, memberNumber: 'M-1', phone: '(818) 555-0100', medicalNotes: 'Kidney disease' },
      { ...MEMBER, firstName: 'John', memberNumber: 'M-2', birthDate: '1950-02-03' },
    ];
    expect(await send('members', rows, false)).toEqual({ saved: 0, problems: [] });
    expect((await list('members')).total).toBe(0);

    expect(await send('members', rows)).toEqual({ saved: 2, problems: [] });
    const { items } = await list('members');
    expect(items.map(({ firstName }) => firstName)).toEqual(['John', 'Mary']);
    expect(items[1]).toMatchObject({ phone: '8185550100' });

    // Secret notes are encrypted like any other, and the history never shows them.
    const id = items[1]?.id ?? '';
    const stored = await api.client.member.findUniqueOrThrow({ where: { id } });
    expect(stored.medicalNotes).not.toContain('Kidney');
    const opened = openedRecordSchema.parse((await owner.get(path('members', `/${id}`))).body);
    expect(opened.item.medicalNotes).toBe('Kidney disease');
    const events = await api.client.auditEvent.findMany({
      where: { companyId, action: 'CREATE', entityType: 'member' },
    });
    expect(events).toHaveLength(2);
    expect(events.find(({ entityId }) => entityId === id)?.after).toMatchObject({
      lastName: 'Stone',
      medicalNotes: '[protected]',
    });
  });

  it('names every problem and then saves nothing', async () => {
    const result = await send('members', [
      { ...MEMBER, memberNumber: 'M-1' },
      { ...MEMBER, lastName: '', birthDate: '02/03/1950', sex: 'X', escorts: 'two' },
    ]);
    expect(result).toEqual({
      saved: 0,
      problems: [
        {
          row: 1,
          fields: {
            lastName: 'missing',
            birthDate: 'invalid_format',
            sex: 'invalid_value',
            escorts: 'invalid_type',
          },
        },
      ],
    });
    expect((await list('members')).total).toBe(0);
  });

  it('finds connected records by the names that people use', async () => {
    await send('garages', [{ name: 'Main  Garage', type: 'GARAGE' }]);
    await send('vehicles', [
      { ...VEHICLE, fleetNumber: '101', plate: '8abc123', garageId: 'main garage' },
      { ...VEHICLE, fleetNumber: '102', plate: '9XYZ' },
    ]);
    await send('drivers', [
      { ...DRIVER, employeeNumber: 'E-7', usualVehicleId: '101' },
      { ...DRIVER, firstName: 'Ani', usualVehicleId: '9xyz' },
      { ...DRIVER, firstName: 'Lena', usualVehicleId: '101 8ABC123' },
    ]);
    const credential = { type: 'CPR_FIRST_AID', expiresOn: '2030-01-31' };
    expect(
      await send('driverCredentials', [
        { ...credential, driverId: 'E-7' },
        { ...credential, driverId: 'Ani Sargsyan' },
        { ...credential, driverId: 'Sargsyan, Lena' },
      ]),
    ).toEqual({ saved: 3, problems: [] });
    const { names } = await list('drivers');
    expect(Object.values(names).sort()).toEqual(['101 8ABC123', '102 9XYZ']);
    expect(Object.values((await list('driverCredentials')).names).sort()).toEqual([
      'Ani Sargsyan',
      'Aram Sargsyan',
      'Lena Sargsyan',
    ]);
  });

  it('refuses a name that nobody has, or that two records have', async () => {
    await send('members', [
      { ...MEMBER, memberNumber: 'M-1' },
      { ...MEMBER, memberNumber: 'M-2', birthDate: '1950-02-03' },
    ]);
    await add('payers', {
      name: 'Golden Plan',
      type: 'MEDICAID',
      requiresAuthorization: true,
      paysNoShow: false,
      noShowWaitFrom: 'ARRIVAL',
      noShowLateGraceMinutes: 0,
      noShowEvidence: 'NONE',
      noShowWithoutArrival: 'NEVER',
      ...NO_CLAIMS,
      status: 'ACTIVE',
    });
    const authorization = {
      ...NO_AMBULANCE,
      payerId: 'Golden Plan',
      validFrom: '2026-01-01',
      validTo: '2026-12-31',
    };
    const { problems } = await send('authorizations', [
      { ...authorization, number: 'A-1', memberId: 'Mary Stone' },
      { ...authorization, number: 'A-2', memberId: 'M-2' },
      { ...authorization, number: 'A-3', memberId: 'M-9' },
      { ...authorization, number: 'A-4' },
    ]);
    expect(problems).toEqual([
      { row: 0, fields: { memberId: 'name_not_unique' } },
      { row: 2, fields: { memberId: 'name_not_found' } },
      { row: 3, fields: { memberId: 'invalid_type' } },
    ]);
  });

  it('never saves the same record twice', async () => {
    const first = { ...MEMBER, birthDate: '1950-02-03' };
    await send('members', [first, { ...MEMBER, firstName: 'John', memberNumber: 'M-2' }]);
    const { problems } = await send('members', [
      { ...first, lastName: 'STONE' },
      { ...MEMBER, firstName: 'Other', memberNumber: 'm-2' },
      { ...first, birthDate: '1960-01-01' },
      { ...first, birthDate: '1960-01-01' },
    ]);
    expect(problems).toEqual([
      { row: 0, fields: { lastName: 'already_saved' } },
      { row: 1, fields: { memberNumber: 'already_saved' } },
      { row: 3, fields: { lastName: 'twice_in_table' } },
    ]);

    await send('vehicles', [{ ...VEHICLE, fleetNumber: '101', plate: 'A1' }]);
    const again = await send('vehicles', [
      { ...VEHICLE, fleetNumber: '102', plate: 'a1' },
      { ...VEHICLE, fleetNumber: '102', plate: 'B2' },
    ]);
    expect(again.problems).toEqual([
      { row: 0, fields: { plate: 'already_saved' } },
      { row: 1, fields: { fleetNumber: 'twice_in_table' } },
    ]);
  });

  it('finds a name that is written a little differently', async () => {
    await send('garages', [{ name: 'North-Side Garage', type: 'GARAGE' }]);
    const vehicles = ['north side garage', 'NorthSide  Garage'].map((garageId, index) => ({
      ...VEHICLE,
      fleetNumber: String(index),
      plate: `A${index}`,
      garageId,
    }));
    expect((await send('vehicles', vehicles)).problems).toEqual([]);
  });

  it('sees nothing of other companies', async () => {
    await send('garages', [{ name: 'Secret garage', type: 'GARAGE' }]);
    const other = await api.createCompany(`import-other-${companyNumber}`);
    const stranger = await api.join(other.token);
    await stranger
      .post(path('garages', '/import'))
      .send({ rows: [{ name: 'X', type: 'GARAGE' }], save: true })
      .expect(404);

    companyId = other.companyId;
    const garage = { name: 'Secret garage', type: 'GARAGE' };
    const vehicle = { ...VEHICLE, fleetNumber: '1', plate: 'A', garageId: 'Secret garage' };
    expect((await send('vehicles', [vehicle], false, stranger)).problems).toEqual([
      { row: 0, fields: { garageId: 'name_not_found' } },
    ]);
    expect((await send('garages', [garage], true, stranger)).saved).toBe(1);
  });

  it('needs the right to edit', async () => {
    const employee = async (permissions: Permission[]) => {
      const response = await owner.post(`/api/v1/companies/${companyId}/team/invitations`).send({
        email: `${crypto.randomUUID()}@example.com`,
        firstName: 'New',
        lastName: 'Person',
        role: 'EMPLOYEE',
        permissions,
      });
      return api.join(createdInvitationSchema.parse(response.body).token);
    };
    const viewer = await employee(['drivers:view']);
    await viewer
      .post(path('drivers', '/import'))
      .send({ rows: [DRIVER], save: false })
      .expect(403);
    const editor = await employee(['drivers:edit']);
    expect((await send('drivers', [DRIVER], true, editor)).saved).toBe(1);
    await owner
      .post(path('runs', '/import'))
      .send({ rows: [{}], save: false })
      .expect(404);
  });

  it('takes the largest table, and refuses a longer one', async () => {
    const rows = Array.from({ length: 2000 }, (_, index) => ({
      ...MEMBER,
      memberNumber: `M-${index}`,
      firstName: `Person ${index}`,
      privateComment: 'Please ring twice and wait at the door. '.repeat(10),
    }));
    expect((await send('members', rows)).saved).toBe(2000);
    expect((await list('members')).total).toBe(2000);
    await owner
      .post(path('members', '/import'))
      .send({ rows: [...rows, MEMBER], save: false })
      .expect(400);
  }, 60_000);

  it('keeps the usual limit for everything else', async () => {
    await owner
      .post(path('garages'))
      .send({ name: 'x'.repeat(200_000), type: 'GARAGE' })
      .expect(413);
  });
});
