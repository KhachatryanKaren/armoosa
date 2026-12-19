import {
  alertsSchema,
  auditPageSchema,
  createdInvitationSchema,
  driverWorkSchema,
  recordSchema,
  tripSchema,
  type Alert,
  type RecordKind,
} from '@armoosa/contracts';
import { addMinutes, toLocal, type Permission } from '@armoosa/domain';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { startTestApi, type Browser, type TestApi } from '../testing.js';

const TIMEZONE = 'America/Los_Angeles';

describe('alerts', () => {
  let api: TestApi;
  let owner: Browser;
  let companyId: string;
  let companyNumber = 0;
  let driverId: string;
  let vehicleId: string;
  let runId: string;
  let memberId: string;
  let levelOfServiceId: string;
  let day: string;

  const path = (rest: string, company = companyId) => `/api/v1/companies/${company}/${rest}`;
  const fromNow = (minutes: number) => addMinutes(new Date(), minutes);

  async function add(kind: RecordKind, fields: object): Promise<string> {
    const response = await owner.post(path(`records/${kind}`)).send(fields);
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    return recordSchema.parse(response.body).id;
  }

  async function employee(permissions: Permission[]): Promise<Browser> {
    const response = await owner.post(path('team/invitations')).send({
      email: `${randomUUID()}@example.com`,
      firstName: 'New',
      lastName: 'Person',
      role: 'EMPLOYEE',
      permissions,
      driverId: null,
    });
    return api.join(createdInvitationSchema.parse(response.body).token);
  }

  /** The times are set directly, so the test does not depend on the time of the day. */
  async function addTrip(change: Parameters<typeof api.client.trip.update>[0]['data']) {
    const response = await owner.post(path('trips')).send({
      memberId,
      serviceDate: day,
      willCall: true,
      pickupTime: null,
      appointmentTime: null,
      pickupLabel: 'Home',
      pickupAddress: '1 Main St, Glendale',
      dropoffLabel: 'Clinic',
      dropoffAddress: '2 Oak Ave, Burbank',
      stops: [],
      levelOfServiceId,
      payerId: null,
      escorts: 0,
      careAttendants: 0,
      notes: null,
      returnTrip: 'NONE',
    });
    const id = z.array(tripSchema).parse(response.body)[0]?.id ?? expect.fail('no trip');
    await api.client.trip.update({ where: { id }, data: change });
    return id;
  }

  const alerts = async (by = owner) =>
    alertsSchema.parse((await by.get(path('alerts')).expect(200)).body);
  const kinds = async () => (await alerts()).map(({ kind }) => kind);
  const handle = ({ kind, subjectId, moment }: Alert, by = owner) =>
    by.post(path('alerts/handle')).send({ kind, subjectId, moment });
  const codeOf = (response: { body: unknown }) =>
    (response.body as { error: { code: string } }).error.code;

  beforeAll(async () => {
    api = await startTestApi();
  });

  afterAll(async () => {
    await api.close();
  });

  beforeEach(async () => {
    companyNumber += 1;
    const company = await api.createCompany(`alerts-${companyNumber}`);
    companyId = company.companyId;
    owner = await api.join(company.token);
    day = toLocal(new Date(), TIMEZONE).day;
    levelOfServiceId = await add('levelsOfService', {
      name: 'Ambulatory',
      positionType: 'AMBULATORY',
      capacityUnits: 1,
      requiresLift: false,
      isAmbulance: false,
      requiresAttendant: false,
      sortOrder: 0,
      status: 'ACTIVE',
    });
    memberId = await add('members', {
      firstName: 'Mary',
      lastName: 'Stone',
      sex: 'UNKNOWN',
      requiresAttendant: false,
      escorts: 0,
      careAttendants: 0,
      status: 'ACTIVE',
    });
    driverId = await add('drivers', {
      firstName: 'Dan',
      lastName: 'Driver',
      phone: '+18185550100',
      urgentButton: false,
      status: 'ACTIVE',
    });
    vehicleId = await add('vehicles', {
      fleetNumber: 'V-1',
      plate: 'ABC123',
      ambulatorySeats: 4,
      wheelchairPositions: 0,
      stretcherPositions: 0,
      hasLift: false,
      fuelType: 'GASOLINE',
      status: 'ACTIVE',
    });
    runId = await add('runs', {
      name: 'Run 1',
      serviceDate: day,
      startTime: '00:00',
      endTime: '23:59',
      driverId,
      vehicleId,
      attendants: 0,
      status: 'PLANNED',
    });
  });

  it('warn about pickups and appointments with the rules of the company', async () => {
    await addTrip({ status: 'SCHEDULED', pickupAt: fromNow(60), appointmentAt: fromNow(120) });
    expect(await kinds()).toEqual([]);
    const soon = await addTrip({ status: 'SCHEDULED', pickupAt: fromNow(20) });
    const late = await addTrip({
      status: 'ASSIGNED',
      runId,
      pickupAt: fromNow(-35),
      pickupUntil: fromNow(-20),
      appointmentAt: fromNow(10),
    });
    expect(await alerts()).toMatchObject([
      {
        kind: 'LATE',
        subjectId: late,
        day,
        trip: { id: late, memberName: 'Mary Stone', status: 'ASSIGNED' },
        run: { id: runId, name: 'Run 1', driverName: 'Dan Driver', driverPhone: '+18185550100' },
        handled: null,
      },
      { kind: 'APPOINTMENT_RISK', subjectId: late },
      { kind: 'PICKUP_SOON', subjectId: soon, run: null },
    ]);

    const settings = (await owner.get(path('settings')).expect(200)).body as object;
    expect(settings).toMatchObject({
      pickupSoonMinutes: 30,
      appointmentRiskMinutes: 30,
      lateRepeatMinutes: 15,
      willCallWaitMinutes: 45,
    });
    await owner
      .put(path('settings'))
      .send({ ...settings, pickupSoonMinutes: 90, appointmentRiskMinutes: 0 })
      .expect(200);
    expect(await kinds()).toEqual(['LATE', 'PICKUP_SOON', 'PICKUP_SOON']);
  });

  it('warn once more about a late trip, also when somebody takes care of it', async () => {
    const id = await addTrip({
      status: 'ASSIGNED',
      runId,
      pickupAt: fromNow(-35),
      pickupUntil: fromNow(-20),
    });
    const [late] = await alerts();
    await handle(late ?? expect.fail('no alert')).expect(204);
    expect((await alerts())[0]?.handled).not.toBeNull();

    await api.client.trip.update({ where: { id }, data: { pickupUntil: fromNow(-31) } });
    expect(await alerts()).toMatchObject([{ kind: 'STILL_LATE', subjectId: id, handled: null }]);
  });

  it('warn when a will-call passenger is ready and nobody has the trip', async () => {
    const release = async (id: string, minutes: number) => {
      await api.client.tripEvent.create({
        data: {
          companyId,
          tripId: id,
          fromStatus: 'WILL_CALL',
          toStatus: 'SCHEDULED',
          actorName: 'Dana',
          createdAt: fromNow(minutes),
        },
      });
      await api.client.trip.update({
        where: { id },
        data: { status: 'SCHEDULED', pickupAt: fromNow(60), pickupUntil: fromNow(75) },
      });
    };
    const there = await addTrip({
      status: 'COMPLETED',
      pickupAt: fromNow(-150),
      droppedOffAt: fromNow(-120),
    });
    const back = await addTrip({ outboundTripId: there });
    await release(back, -50);
    expect(await alerts()).toMatchObject([{ kind: 'READY_WAIT', subjectId: back, run: null }]);

    // The office gave it a time before the passenger was even there.
    await api.client.trip.update({ where: { id: there }, data: { droppedOffAt: fromNow(-40) } });
    expect(await kinds()).toEqual([]);
    await api.client.trip.update({ where: { id: there }, data: { droppedOffAt: fromNow(-120) } });
    expect(await kinds()).toEqual(['READY_WAIT']);

    await api.client.trip.update({ where: { id: back }, data: { status: 'ASSIGNED', runId } });
    expect(await kinds()).toEqual([]);
  });

  it('remind of a will-call after the passenger was brought there', async () => {
    const outbound = await addTrip({
      status: 'COMPLETED',
      pickupAt: fromNow(-6 * 60),
      droppedOffAt: fromNow(-5 * 60),
    });
    const back = await addTrip({ outboundTripId: outbound });
    expect(await kinds()).toEqual([]);
    await api.client.trip.update({
      where: { id: outbound },
      data: { droppedOffAt: fromNow(-7 * 60) },
    });
    expect(await alerts()).toMatchObject([{ kind: 'WILL_CALL', subjectId: back }]);
  });

  it('ask about the way back when the passenger did not come', async () => {
    const there = await addTrip({ status: 'ASSIGNED', runId, pickupAt: fromNow(200) });
    const back = await addTrip({
      status: 'ASSIGNED',
      runId,
      pickupAt: fromNow(400),
      outboundTripId: there,
    });
    expect(await kinds()).toEqual([]);
    await api.client.trip.update({ where: { id: there }, data: { status: 'NO_SHOW' } });
    expect(await alerts()).toMatchObject([{ kind: 'WAY_BACK', subjectId: back }]);
    await api.client.trip.update({ where: { id: back }, data: { status: 'CANCELLED' } });
    expect(await kinds()).toEqual([]);
  });

  it('show a driver who sends no location, only while there are trips', async () => {
    const shift = await api.client.driverShift.create({
      data: { companyId, driverId, runId, vehicleId, startedAt: fromNow(-60) },
    });
    expect(await kinds()).toEqual([]);
    await addTrip({ status: 'ASSIGNED', runId, pickupAt: fromNow(200) });
    expect(await alerts()).toMatchObject([
      { kind: 'NO_LOCATION', subjectId: shift.id, trip: null, run: { id: runId } },
    ]);
    const position = { companyId, shiftId: shift.id, latitude: 34, longitude: -118, accuracy: 9 };
    await api.client.driverPosition.create({
      data: { ...position, id: randomUUID(), recordedAt: fromNow(-2) },
    });
    expect(await kinds()).toEqual([]);
    // A forgotten shift is not recorded after 16 hours, so it cannot be silent either.
    await api.client.driverShift.update({
      where: { id: shift.id },
      data: { startedAt: fromNow(-17 * 60) },
    });
    expect(await kinds()).toEqual([]);
  });

  it('show a driver who is faster than the company allows, until half an hour has passed', async () => {
    const shift = await api.client.driverShift.create({
      data: { companyId, driverId, runId, vehicleId, startedAt: fromNow(-120) },
    });
    const drive = (minutesAgo: number, speed: number | null) =>
      api.client.driverPosition.create({
        data: {
          companyId,
          shiftId: shift.id,
          id: randomUUID(),
          latitude: 34,
          longitude: -118,
          accuracy: 9,
          recordedAt: fromNow(-minutesAgo),
          speed,
        },
      });
    // 80 miles in an hour are 35.8 meters in a second.
    await drive(100, 40);
    await drive(3, 35.9);
    await drive(2, null);
    expect(await kinds()).toEqual([]);
    const first = await drive(20, 36.5);
    await drive(5, 38);
    expect(await alerts()).toMatchObject([
      {
        kind: 'SPEED',
        subjectId: shift.id,
        moment: first.recordedAt.toISOString(),
        trip: null,
        run: { id: runId },
        speed: { top: 85, limit: 80, unit: 'MILE' },
      },
    ]);

    const settings = (await owner.get(path('settings')).expect(200)).body as object;
    expect(settings).toMatchObject({ speedLimit: 80 });
    const limit = (speedLimit: number) =>
      owner
        .put(path('settings'))
        .send({ ...settings, speedLimit })
        .expect(200);
    await limit(0);
    expect(await kinds()).toEqual([]);
    await limit(70);
    expect((await alerts())[0]?.speed).toEqual({ top: 85, limit: 70, unit: 'MILE' });
    await limit(80);

    await api.client.driverShift.update({ where: { id: shift.id }, data: { endedAt: new Date() } });
    expect(await kinds()).toEqual([]);
  });

  it('show a reported problem until it is resolved', async () => {
    await owner
      .post(path(`runs/${runId}/problems`))
      .send({ type: 'BREAKDOWN', tripId: null, description: 'Flat tire', releaseTrips: false })
      .expect(204);
    const [alert] = await alerts();
    expect(alert).toMatchObject({
      kind: 'PROBLEM',
      run: { id: runId },
      problem: { type: 'BREAKDOWN', description: 'Flat tire' },
    });
    await owner
      .post(path(`problems/${alert?.subjectId}/resolve`))
      .send({ actionTaken: 'Changed' })
      .expect(204);
    expect(await alerts()).toEqual([]);
  });

  it('are handled once, and come back when the plan changes', async () => {
    const id = await addTrip({ status: 'SCHEDULED', pickupAt: fromNow(20) });
    const [alert = expect.fail('no alert')] = await alerts();
    await handle(alert).expect(204);
    expect(codeOf(await handle(alert).expect(409))).toBe('alert_handled');
    expect((await alerts())[0]?.handled).toMatchObject({ by: 'Test Person' });

    await api.client.trip.update({ where: { id }, data: { pickupAt: fromNow(25) } });
    expect((await alerts())[0]?.handled).toBeNull();
    expect(codeOf(await handle(alert).expect(409))).toBe('alert_over');

    await api.openHistory(owner, companyId);
    const audit = await owner.get(path('audit?entityType=handled_alert')).expect(200);
    expect(auditPageSchema.parse(audit.body).items).toMatchObject([{ entityId: id }]);
  });

  it('tell when a driver has not read a change, until they read it', async () => {
    const invited = await owner
      .post(path('team/invitations'))
      .send({
        email: `${randomUUID()}@example.com`,
        firstName: 'Dan',
        lastName: 'Driver',
        role: 'DRIVER',
        permissions: [],
        driverId,
      })
      .expect(201);
    const dan = await api.join(createdInvitationSchema.parse(invited.body).token);
    const readPlan = async () => {
      const work = await dan.get(path('driver/work')).expect(200);
      const run = driverWorkSchema.parse(work.body).runs.find(({ id }) => id === runId);
      await dan
        .post(path(`driver/runs/${runId}/read`))
        .send({ version: run?.version })
        .expect(204);
    };
    /** As if the office had saved everything some time ago. */
    const letPass = async () => {
      const updatedAt = fromNow(-11);
      await api.client.run.updateMany({ where: { companyId }, data: { updatedAt } });
      await api.client.trip.updateMany({ where: { companyId }, data: { updatedAt } });
      await api.client.member.updateMany({ where: { companyId }, data: { updatedAt } });
      await api.client.vehicle.updateMany({ where: { companyId }, data: { updatedAt } });
    };
    const assigned = { status: 'ASSIGNED', runId } as const;
    const first = await addTrip({ ...assigned, pickupAt: fromNow(50) });
    await letPass();
    // A driver who does not use the app is not missed.
    expect(await kinds()).toEqual([]);
    await readPlan();
    expect(await kinds()).toEqual([]);

    await api.client.trip.update({ where: { id: first }, data: { pickupAt: fromNow(55) } });
    expect(await kinds()).toEqual([]);
    await letPass();
    const [alert = expect.fail('no alert')] = await alerts();
    expect(alert).toMatchObject({
      kind: 'NOT_READ',
      subjectId: runId,
      day,
      trip: null,
      run: { driverName: 'Dan Driver', driverPhone: '+18185550100' },
    });
    await handle(alert).expect(204);
    expect((await alerts())[0]?.handled).not.toBeNull();

    await readPlan();
    expect(await kinds()).toEqual([]);
    await handle(alert).expect(409);

    // Nobody should drive to a cancelled trip.
    await api.client.trip.update({ where: { id: first }, data: { status: 'CANCELLED' } });
    await letPass();
    expect(await kinds()).toEqual(['NOT_READ']);
    await readPlan();

    // Nothing that is left in the run shows that a trip was taken away.
    const near = { ...assigned, pickupAt: fromNow(50) };
    await addTrip(near);
    const taken = await addTrip(near);
    await letPass();
    await readPlan();
    await owner
      .put(path(`trips/${taken}/run`))
      .send({ runId: null })
      .expect(200);
    await api.client.trip.updateMany({ where: { id: taken }, data: { serviceDate: new Date(0) } });
    expect(await kinds()).toEqual([]);
    await api.client.runReading.updateMany({
      where: { companyId },
      data: { tripLeftAt: fromNow(-11) },
    });
    expect(await kinds()).toEqual(['NOT_READ']);
    await api.client.run.update({ where: { id: runId }, data: { status: 'FINISHED' } });
    expect(await kinds()).toEqual([]);
  });

  it('need the right for dispatch, and stay inside the company', async () => {
    await addTrip({ status: 'SCHEDULED', pickupAt: fromNow(20) });
    const [alert = expect.fail('no alert')] = await alerts();
    await (await employee(['trips:view'])).get(path('alerts')).expect(403);
    const viewer = await employee(['dispatch:view']);
    expect(await alerts(viewer)).toHaveLength(1);
    await handle(alert, viewer).expect(403);

    const foreign = await api.createCompany(`foreign-alerts-${companyNumber}`);
    const stranger = await api.join(foreign.token);
    await stranger.get(path('alerts')).expect(404);
    const own = await stranger.get(path('alerts', foreign.companyId)).expect(200);
    expect(own.body).toEqual([]);
    const { kind, subjectId, moment } = alert;
    await stranger
      .post(path('alerts/handle', foreign.companyId))
      .send({ kind, subjectId, moment })
      .expect(409);
  });
});
