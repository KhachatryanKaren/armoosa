import {
  auditPageSchema,
  boardSchema,
  createdInvitationSchema,
  openedTripSchema,
  overviewSchema,
  recordPageSchema,
  recordSchema,
  tripSchema,
  type RecordKind,
} from '@armoosa/contracts';
import type { Permission } from '@armoosa/domain';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { startTestApi, type Browser, type TestApi } from '../testing.js';

const DAY = '2027-01-20';

describe('problems on a run', () => {
  let api: TestApi;
  let owner: Browser;
  let companyId: string;
  let companyNumber = 0;
  let driverId: string;
  let runId: string;
  let tripIds: string[];

  const path = (rest: string, company = companyId) => `/api/v1/companies/${company}/${rest}`;

  async function add(kind: RecordKind, fields: object): Promise<string> {
    const response = await owner.post(path(`records/${kind}`)).send(fields);
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    return recordSchema.parse(response.body).id;
  }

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

  const report = (change: object = {}, by = owner) =>
    by.post(path(`runs/${runId}/problems`)).send({
      type: 'BREAKDOWN',
      description: 'Flat tire on the highway',
      releaseTrips: false,
      ...change,
    });
  const resolve = (id: string, actionTaken = 'Second vehicle sent', by = owner) =>
    by.post(path(`problems/${id}/resolve`)).send({ actionTaken });
  const board = async () =>
    boardSchema.parse((await owner.get(path(`board?date=${DAY}`)).expect(200)).body);
  const problems = async () => (await board()).runs[0]?.problems ?? [];

  beforeAll(async () => {
    api = await startTestApi();
  });

  afterAll(async () => {
    await api.close();
  });

  beforeEach(async () => {
    companyNumber += 1;
    const company = await api.createCompany(`problems-${companyNumber}`);
    companyId = company.companyId;
    owner = await api.join(company.token);
    const memberId = await add('members', {
      firstName: 'Mary',
      lastName: 'Stone',
      sex: 'FEMALE',
      requiresAttendant: false,
      escorts: 0,
      careAttendants: 0,
      status: 'ACTIVE',
    });
    const levelOfServiceId = await add('levelsOfService', {
      name: 'Ambulatory',
      positionType: 'AMBULATORY',
      capacityUnits: 1,
      requiresLift: false,
      isAmbulance: false,
      requiresAttendant: false,
      sortOrder: 0,
      status: 'ACTIVE',
    });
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
    tripIds = [];
    for (const pickupTime of ['08:00', '09:00', '10:00']) {
      const created = await owner.post(path('trips')).send({
        memberId,
        serviceDate: DAY,
        willCall: false,
        pickupTime,
        pickupAddress: '1 Main St',
        dropoffAddress: '2 Oak Ave',
        stops: [],
        levelOfServiceId,
        escorts: 0,
        careAttendants: 0,
        returnTrip: 'NONE',
      });
      const id = z.array(tripSchema).parse(created.body)[0]?.id ?? '';
      await owner
        .put(path(`trips/${id}/run`))
        .send({ runId })
        .expect(200);
      tripIds.push(id);
    }
  });

  it('are shown on the board and the overview until somebody resolves them', async () => {
    await report({ type: 'DELAY', description: 'Traffic' }).expect(204);
    await report({ tripId: tripIds[0] }).expect(204);
    expect(await problems()).toMatchObject([
      { type: 'BREAKDOWN', severity: 'HIGH', tripId: tripIds[0] },
      { type: 'DELAY', severity: 'MEDIUM', tripId: null },
    ]);
    const overview = async () =>
      overviewSchema.parse((await owner.get(path('overview')).expect(200)).body).problems;
    expect(await overview()).toMatchObject([
      { type: 'BREAKDOWN', runName: 'Morning', day: DAY },
      { type: 'DELAY' },
    ]);

    const id = (await problems())[0]?.id ?? '';
    await resolve(id, '').expect(400);
    await resolve(id).expect(204);
    const again = await resolve(id).expect(409);
    expect(again.body).toHaveProperty(['error', 'code'], 'already_resolved');
    expect(await problems()).toHaveLength(1);
    expect(await overview()).toHaveLength(1);

    // It stays in the incidents of the fleet, where it can be edited without losing its run.
    const incidents = recordPageSchema.parse((await owner.get(path('records/incidents'))).body);
    const item = incidents.items.find((incident) => incident.id === id);
    expect(item).toMatchObject({
      driverId,
      status: 'RESOLVED',
      actionTaken: 'Second vehicle sent',
    });
    await owner
      .put(path(`records/incidents/${id}`))
      .send({ ...item, status: 'OPEN' })
      .expect(200);
    expect(await problems()).toHaveLength(2);

    await api.openHistory(owner, companyId);
    const history = auditPageSchema.parse(
      (await owner.get(path('audit?entityType=incident')).expect(200)).body,
    );
    expect(history.items.map(({ action }) => action)).toEqual([
      'UPDATE',
      'UPDATE',
      'CREATE',
      'CREATE',
    ]);
  });

  it('can free the trips that have not started', async () => {
    await owner
      .post(path(`trips/${tripIds[0]}/step`))
      .send({ from: 'ASSIGNED', to: 'EN_ROUTE' })
      .expect(200);
    await report({ releaseTrips: true }).expect(204);
    const { runs, unassigned } = await board();
    expect(runs[0]?.trips.map(({ id }) => id)).toEqual([tripIds[0]]);
    expect(unassigned.map(({ id }) => id)).toEqual(tripIds.slice(1));
    const opened = openedTripSchema.parse((await owner.get(path(`trips/${tripIds[1]}`))).body);
    expect(opened.events.at(-1)).toMatchObject({ toStatus: 'SCHEDULED', note: 'Morning → –' });
  });

  it('need the right to dispatch, an open run and a trip of that run', async () => {
    const viewer = await employee(['dispatch:view', 'costs:edit']);
    await report({}, viewer).expect(403);
    const dispatcher = await employee(['dispatch:edit']);
    await report({}, dispatcher).expect(204);
    const id = (await problems())[0]?.id ?? '';
    await resolve(id, 'Done', viewer).expect(403);

    const other = await api.createCompany(`problems-other-${companyNumber}`);
    const stranger = await api.join(other.token);
    await stranger
      .post(path(`runs/${runId}/problems`, other.companyId))
      .send({ type: 'DELAY', description: 'Traffic', releaseTrips: false })
      .expect(404);
    await stranger
      .post(path(`problems/${id}/resolve`, other.companyId))
      .send({ actionTaken: 'Done' })
      .expect(404);
    await resolve(id, 'Done', dispatcher).expect(204);

    const otherTrip = await report({ tripId: crypto.randomUUID() }).expect(400);
    expect(otherTrip.body).toHaveProperty(['error', 'fields', 'tripId'], 'unknown_reference');
    await report({ type: 'COMPLAINT' }).expect(400);

    // An incident without a run is resolved in the running costs.
    const incident = await add('incidents', {
      happenedOn: '2026-01-05',
      type: 'COMPLAINT',
      severity: 'LOW',
      description: 'Music too loud',
      status: 'OPEN',
    });
    await resolve(incident).expect(404);

    await api.client.run.update({ where: { id: runId }, data: { status: 'FINISHED' } });
    const closed = await report().expect(409);
    expect(closed.body).toHaveProperty(['error', 'code'], 'run_closed');
  });

  it('keep their run from being deleted', async () => {
    await report({ releaseTrips: true }).expect(204);
    const refused = await owner.delete(path(`records/runs/${runId}`)).expect(409);
    expect(refused.body).toHaveProperty(['error', 'code'], 'in_use');
  });
});
