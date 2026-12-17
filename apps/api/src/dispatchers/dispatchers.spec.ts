import {
  boardSchema,
  createdInvitationSchema,
  dispatchersSchema,
  openedTripSchema,
  recordPageSchema,
  recordSchema,
  responsibleSchema,
  teamSchema,
  tripSchema,
  type Dispatchers,
  type RecordKind,
} from '@armoosa/contracts';
import type { Permission } from '@armoosa/domain';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { startTestApi, type Browser, type TestApi } from '../testing.js';

const DAY = '2027-01-20';

describe('responsible dispatchers', () => {
  let api: TestApi;
  let owner: Browser;
  let companyId: string;
  let companyNumber = 0;
  let driverId: string;
  let tripId: string;
  let runId: string;

  const path = (rest: string, company = companyId) => `/api/v1/companies/${company}/${rest}`;

  async function add(kind: RecordKind, fields: object): Promise<string> {
    const response = await owner.post(path(`records/${kind}`)).send(fields);
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    return recordSchema.parse(response.body).id;
  }

  async function employee(firstName: string, permissions: Permission[]): Promise<Browser> {
    const email = `${crypto.randomUUID()}@example.com`;
    const response = await owner.post(path('team/invitations')).send({
      email,
      firstName,
      lastName: 'Lee',
      role: 'EMPLOYEE',
      permissions,
    });
    const browser = await api.join(createdInvitationSchema.parse(response.body).token);
    // People choose their name themselves when they join, and here everybody has the same one.
    await api.client.user.update({ where: { email }, data: { firstName, lastName: 'Lee' } });
    return browser;
  }

  const people = async (): Promise<Dispatchers> =>
    dispatchersSchema.parse((await owner.get(path('dispatchers')).expect(200)).body);
  const idOf = async (name: string) =>
    (await people()).find((person) => person.name === `${name} Lee`)?.userId ?? expect.fail(name);
  const setDriver = (userIds: string[], by = owner) =>
    by.put(path(`drivers/${driverId}/dispatchers`)).send({ userIds });
  const setTrip = (userIds: string[], by = owner) =>
    by.put(path(`trips/${tripId}/dispatchers`)).send({ userIds });
  const ofDriver = async () =>
    responsibleSchema.parse((await owner.get(path(`drivers/${driverId}/dispatchers`))).body)
      .userIds;

  beforeAll(async () => {
    api = await startTestApi();
  });

  afterAll(async () => {
    await api.close();
  });

  beforeEach(async () => {
    companyNumber += 1;
    const company = await api.createCompany(`dispatchers-${companyNumber}`);
    companyId = company.companyId;
    owner = await api.join(company.token);
    const levels = await owner.get(path('records/levelsOfService'));
    const memberId = await add('members', {
      firstName: 'Mary',
      lastName: 'Stone',
      sex: 'FEMALE',
      requiresAttendant: false,
      escorts: 0,
      careAttendants: 0,
      status: 'ACTIVE',
    });
    const levelOfServiceId =
      recordPageSchema.parse(levels.body).items[0]?.id ??
      (await add('levelsOfService', {
        name: 'Ambulatory',
        positionType: 'AMBULATORY',
        capacityUnits: 1,
        requiresLift: false,
        isAmbulance: false,
        requiresAttendant: false,
        sortOrder: 0,
        status: 'ACTIVE',
      }));
    driverId = await add('drivers', {
      firstName: 'Dan',
      lastName: 'Driver',
      urgentButton: true,
      status: 'ACTIVE',
    });
    runId = await add('runs', {
      name: 'Morning',
      serviceDate: DAY,
      startTime: '06:00',
      endTime: '14:00',
      driverId,
      attendants: 0,
      status: 'PLANNED',
    });
    const created = await owner.post(path('trips')).send({
      memberId,
      serviceDate: DAY,
      willCall: false,
      pickupTime: '09:00',
      pickupAddress: '1 Main St',
      dropoffAddress: '2 Oak Ave',
      stops: [],
      levelOfServiceId,
      escorts: 0,
      careAttendants: 0,
      returnTrip: 'NONE',
    });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    tripId = z.array(tripSchema).parse(created.body)[0]?.id ?? '';
    await owner
      .put(path(`trips/${tripId}/run`))
      .send({ runId })
      .expect(200);
  });

  it('are shown on the board and in the trip, and are written to the history', async () => {
    await employee('Ann', ['dispatch:edit', 'trips:view']);
    await employee('Bob', ['dispatch:view']);
    const [ann, bob] = [await idOf('Ann'), await idOf('Bob')];
    await setDriver([ann, ann]).expect(204);
    await setTrip([bob]).expect(204);

    const board = boardSchema.parse((await owner.get(path(`board?date=${DAY}`))).body);
    expect(board.runs[0]).toMatchObject({
      dispatcherIds: [ann],
      trips: [{ dispatcherIds: [bob] }],
    });
    const opened = openedTripSchema.parse((await owner.get(path(`trips/${tripId}`))).body);
    expect(opened.driverDispatcherIds).toEqual([ann]);

    // Saving the same people again is not a change.
    await setDriver([ann]).expect(204);
    await setTrip([]).expect(204);
    const changes = await api.client.auditEvent.findMany({
      where: { companyId, action: 'UPDATE', entityType: { in: ['driver', 'trip'] } },
      orderBy: { id: 'asc' },
    });
    expect(changes.map(({ entityType, after }) => [entityType, after])).toEqual([
      ['driver', { dispatchers: ['Ann Lee'] }],
      ['trip', { dispatchers: ['Bob Lee'] }],
      ['trip', { dispatchers: [] }],
    ]);
  });

  it('must have access to dispatch when they are added', async () => {
    const ann = await employee('Ann', ['dispatch:edit']);
    await employee('Cat', ['members:view']);
    const [annId, catId] = [await idOf('Ann'), await idOf('Cat')];
    await setDriver([catId]).expect(400);
    await setDriver([crypto.randomUUID()]).expect(400);
    // The right to give work to people is separate from dispatching.
    await setDriver([annId], ann).expect(403);
    await setTrip([annId], ann).expect(403);
    await ann.get(path('dispatchers')).expect(200);

    const other = await api.createCompany(`foreign-dispatchers-${companyNumber}`);
    const stranger = await api.join(other.token);
    await stranger
      .put(path(`drivers/${driverId}/dispatchers`, other.companyId))
      .send({ userIds: [] })
      .expect(404);
    await stranger
      .put(path(`trips/${tripId}/dispatchers`, other.companyId))
      .send({ userIds: [] })
      .expect(404);
  });

  it('stop being responsible when they leave the company', async () => {
    await employee('Ann', ['dispatch:edit']);
    const annId = await idOf('Ann');
    await setDriver([annId]).expect(204);
    await setTrip([annId]).expect(204);
    const team = teamSchema.parse((await owner.get(path('team'))).body);
    const membership = team.members.find(({ userId }) => userId === annId);
    await owner.delete(path(`team/${membership?.id}`)).expect(204);
    expect(await ofDriver()).toEqual([]);
    expect(await api.client.tripDispatcher.count({ where: { companyId } })).toBe(0);
  });
});
