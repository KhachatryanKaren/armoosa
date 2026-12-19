import {
  appTokensSchema,
  boardSchema,
  createdInvitationSchema,
  driverWorkSchema,
  inspectionDaySchema,
  inspectionFormsSchema,
  inspectionPageSchema,
  openedChargeSchema,
  openedTripSchema,
  overviewSchema,
  recordPageSchema,
  recordSchema,
  teamSchema,
  tripLogSchema,
  tripSchema,
  type AppTokens,
  type DriverWork,
  odometerHistorySchema,
  type RecordKind,
} from '@armoosa/contracts';
import { toLocal, toLocalText } from '@armoosa/domain';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  EXACT_RATES,
  NO_CLAIMS,
  PASSWORD,
  startTestApi,
  type Browser,
  type TestApi,
} from '../testing.js';

/**
 * A fixed timezone where it is about noon now. Otherwise "an hour ago" is yesterday when the tests
 * run soon after midnight.
 */
const HOURS_TO_NOON = 12 - new Date().getUTCHours();
// The sign of these names is the other way round: `Etc/GMT-3` is three hours ahead.
const TIMEZONE = `Etc/GMT${HOURS_TO_NOON > 0 ? '-' : '+'}${Math.abs(HOURS_TO_NOON)}`;
const TODAY = toLocal(new Date(), TIMEZONE).day;
const HERE = { latitude: 34.1425, longitude: -118.2551, accuracy: 12 };
const DRAWING = 'M10 20L30 40L50 10M100 100L120 130';

interface Person {
  readonly firstName: string;
  readonly email: string;
  readonly driverId: string;
}

describe('driver app', () => {
  let api: TestApi;
  let owner: Browser;
  let companyId: string;
  let companyNumber = 0;
  let ids: Record<'member' | 'level' | 'payer' | 'vehicle' | 'reason' | 'run', string>;
  let dan: Person;
  let phone: Phone;

  const path = (rest: string, company = companyId) => `/api/v1/companies/${company}/${rest}`;

  /** The driver app: no cookies, only a token in the header. */
  class Phone {
    private constructor(readonly tokens: AppTokens) {}

    static async login(email: string): Promise<Phone> {
      const response = await api
        .browser()
        .post('/api/v1/auth/app/login')
        .send({ email, password: PASSWORD })
        .expect(200);
      expect(response.headers['set-cookie']).toBeUndefined();
      return new Phone(appTokensSchema.parse(response.body));
    }

    get(rest: string) {
      return api.browser().get(path(rest)).auth(this.tokens.accessToken, { type: 'bearer' });
    }

    post(rest: string, body: object) {
      return api
        .browser()
        .post(path(rest))
        .auth(this.tokens.accessToken, { type: 'bearer' })
        .send(body);
    }

    async work(): Promise<DriverWork> {
      return driverWorkSchema.parse((await this.get('driver/work').expect(200)).body);
    }

    shift(step: 'start' | 'finish', body: object = {}, runId = ids.run) {
      return this.post(`driver/runs/${runId}/${step}`, { secondsAgo: 0, odometer: null, ...body });
    }

    step(tripId: string, from: string, to: string, change: object = {}) {
      return this.post(`driver/trips/${tripId}/step`, {
        requestId: randomUUID(),
        from,
        to,
        secondsAgo: 0,
        calledSecondsAgo: null,
        location: null,
        signature: null,
        ...change,
      });
    }
  }

  async function add(kind: RecordKind, fields: object): Promise<string> {
    const response = await owner.post(path(`records/${kind}`)).send(fields);
    expect(response.status, `${kind}: ${JSON.stringify(response.body)}`).toBe(201);
    return recordSchema.parse(response.body).id;
  }

  const invitation = (driverId: string | null, change: object = {}) => ({
    email: `${randomUUID()}@example.com`,
    firstName: 'New',
    lastName: 'Person',
    role: 'DRIVER',
    permissions: [],
    driverId,
    ...change,
  });

  async function driver(firstName: string): Promise<Person> {
    const driverId = await add('drivers', {
      firstName,
      lastName: 'Driver',
      urgentButton: false,
      status: 'ACTIVE',
    });
    const body = invitation(driverId);
    const response = await owner.post(path('team/invitations')).send(body).expect(201);
    await api.join(createdInvitationSchema.parse(response.body).token);
    return { firstName, email: body.email, driverId };
  }

  const addRun = (change: object = {}) =>
    add('runs', {
      name: `Run ${randomUUID()}`,
      serviceDate: TODAY,
      startTime: '00:00',
      endTime: '23:59',
      driverId: dan.driverId,
      vehicleId: ids.vehicle,
      attendants: 0,
      status: 'PLANNED',
      ...change,
    });

  async function addTrip(runId = ids.run): Promise<string> {
    const response = await owner.post(path('trips')).send({
      memberId: ids.member,
      serviceDate: TODAY,
      willCall: false,
      pickupTime: '09:00',
      appointmentTime: '10:00',
      pickupLabel: 'Home',
      pickupAddress: '1 Main St, Glendale',
      dropoffLabel: 'Clinic',
      dropoffAddress: '2 Oak Ave, Burbank',
      stops: [],
      levelOfServiceId: ids.level,
      payerId: ids.payer,
      escorts: 0,
      careAttendants: 0,
      notes: 'Gate code 1234',
      returnTrip: 'NONE',
    });
    const id = z.array(tripSchema).parse(response.body)[0]?.id ?? expect.fail('no trip');
    await owner
      .put(path(`trips/${id}/run`))
      .send({ runId })
      .expect(200);
    return id;
  }

  const opened = async (id: string) =>
    openedTripSchema.parse((await owner.get(path(`trips/${id}`)).expect(200)).body);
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
    const company = await api.createCompany(`driver-${companyNumber}`);
    companyId = company.companyId;
    await api.client.companySettings.update({
      where: { companyId },
      data: { timezone: TIMEZONE },
    });
    owner = await api.join(company.token);
    ids = { member: '', level: '', payer: '', vehicle: '', reason: '', run: '' };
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
    const rateScheduleId = await add('rateSchedules', {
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
      rateScheduleId,
      paysNoShow: true,
      noShowWaitFrom: 'ARRIVAL',
      noShowLateGraceMinutes: 0,
      noShowEvidence: 'BOTH',
      noShowWithoutArrival: 'NEVER',
      ...NO_CLAIMS,
      status: 'ACTIVE',
    });
    ids.reason = await add('noShowReasons', {
      code: 'NOT_HOME',
      label: 'Nobody at home',
      billable: true,
      sortOrder: 0,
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
      requiresAttendant: false,
      escorts: 0,
      careAttendants: 0,
      status: 'ACTIVE',
    });
    dan = await driver('Dan');
    ids.run = await addRun();
    phone = await Phone.login(dan.email);
  });

  it('shows the office which drivers can open the driver app', async () => {
    const driverId = await add('drivers', {
      firstName: 'Nobody',
      lastName: 'Invited',
      urgentButton: false,
      status: 'ACTIVE',
    });
    const response = await owner.get(path('records/drivers')).expect(200);
    const { items } = recordPageSchema.parse(response.body);
    const hasLogin = (id: string | null) => items.find((item) => item.id === id)?.hasLogin;
    expect(hasLogin(dan.driverId)).toBe(true);
    expect(hasLogin(driverId)).toBe(false);
  });

  it('signs in without cookies, renews the login and signs out', async () => {
    const renewalId = randomUUID();
    const send = (step: string, refreshToken: string) =>
      api.browser().post(`/api/v1/auth/app/${step}`).send({ refreshToken, renewalId });
    const { refreshToken } = phone.tokens;
    const renew = async () =>
      appTokensSchema.parse((await send('refresh', refreshToken ?? '').expect(200)).body);
    const next = await renew();
    expect(next.refreshToken).not.toBe(refreshToken);

    // The answer was lost and the internet came back an hour later.
    const anHourAgo = new Date(Date.now() - 3_600_000);
    await api.client.session.updateMany({ data: { rotatedAt: anHourAgo } });
    expect((await renew()).refreshToken).toBe(next.refreshToken);

    await send('logout', next.refreshToken ?? '').expect(204);
    await send('refresh', next.refreshToken ?? '').expect(401);
    // The short access token stops at once too.
    await phone.get('driver/work').expect(401);
  });

  it('is only for drivers who are connected to a driver record', async () => {
    await owner.get(path('driver/work')).expect(403);
    const refused = await owner.post(path('team/invitations')).send(invitation(null)).expect(400);
    expect(refused.body).toMatchObject({ error: { fields: { driverId: 'driver_missing' } } });

    const { email, driverId } = await driver('Unconnected');
    await api.client.membership.updateMany({ where: { driverId }, data: { driverId: null } });
    const other = await Phone.login(email);
    expect(codeOf(await other.get('driver/work').expect(403))).toBe('driver_not_connected');
    // A driver still sees nothing of the office.
    await phone.get('trips').expect(403);
    await phone.get('team').expect(403);

    const team = teamSchema.parse((await owner.get(path('team')).expect(200)).body);
    const member = team.members.find((candidate) => candidate.email === email);
    const connect = (driverId: string, role = 'DRIVER') =>
      owner.put(path(`team/${member?.id}`)).send({ role, permissions: [], driverId });
    expect(codeOf(await connect(dan.driverId).expect(409))).toBe('driver_connected');
    await connect(randomUUID()).expect(400);
    const eve = await add('drivers', {
      firstName: 'Eve',
      lastName: 'Driver',
      urgentButton: false,
      status: 'ACTIVE',
    });
    await connect(eve).expect(204);
    expect((await other.work()).runs).toEqual([]);
    // Another role loses the connection.
    await connect(eve, 'EMPLOYEE').expect(204);
    await other.get('driver/work').expect(403);
  });

  it('refuses a driver with a login when inviting, and a driver of another company', async () => {
    const send = (driverId: string) =>
      owner.post(path('team/invitations')).send(invitation(driverId));
    expect(codeOf(await send(dan.driverId).expect(409))).toBe('driver_connected');
    const foreign = await api.createCompany(`foreign-driver-${companyNumber}`);
    const stranger = await api.join(foreign.token);
    await stranger
      .post(path('team/invitations', foreign.companyId))
      .send(invitation(dan.driverId))
      .expect(400);
  });

  it('does a trip from the start of the shift to the signature', async () => {
    const tripId = await addTrip();
    const work = await phone.work();
    expect(work.today).toBe(TODAY);
    expect(work.noShowReasons).toEqual([{ id: ids.reason, label: 'Nobody at home' }]);
    expect(work.runs).toMatchObject([
      {
        id: ids.run,
        shift: null,
        trips: [{ id: tripId, passengerName: 'Rose Stone', notes: 'Gate code 1234' }],
      },
    ]);
    expect(JSON.stringify(work)).not.toContain('Golden Plan');

    expect(codeOf(await phone.step(tripId, 'ASSIGNED', 'EN_ROUTE').expect(409))).toBe(
      'shift_not_started',
    );
    await phone.shift('start', { odometer: 1000, secondsAgo: 3600 }).expect(204);
    await phone.shift('start', { odometer: 2000 }).expect(204);

    await phone.step(tripId, 'ASSIGNED', 'EN_ROUTE', { secondsAgo: 3000 }).expect(204);
    await phone
      .step(tripId, 'EN_ROUTE', 'ARRIVED', { secondsAgo: 2400, location: HERE })
      .expect(204);
    await phone.step(tripId, 'ARRIVED', 'COMPLETED').expect(409);
    await phone.step(tripId, 'ARRIVED', 'ON_BOARD', { secondsAgo: 1800 }).expect(204);
    expect(codeOf(await phone.shift('finish').expect(409))).toBe('trips_open');

    const signature = { signer: 'PASSENGER', name: 'Rose Stone', drawing: DRAWING };
    const wrong = { ...signature, drawing: 'M0 0"/><script>' };
    await phone.step(tripId, 'ON_BOARD', 'COMPLETED', { signature: wrong }).expect(400);
    await phone.step(tripId, 'ON_BOARD', 'COMPLETED', { secondsAgo: 600, signature }).expect(204);

    const { trip, done, events, signatures } = await opened(tripId);
    expect(trip.status).toBe('COMPLETED');
    expect(done).toMatchObject({ driverId: dan.driverId, vehicleId: ids.vehicle });
    const minutes =
      (Date.parse(done.droppedOffAt ?? '') - Date.parse(done.pickedUpAt ?? '')) / 60_000;
    expect(minutes).toBeCloseTo(20, 1);
    expect(events.find(({ toStatus }) => toStatus === 'ARRIVED')?.location).toEqual({
      latitude: HERE.latitude,
      longitude: HERE.longitude,
    });
    expect(signatures).toMatchObject([signature]);
    const [saved] = await api.client.tripSignature.findMany({ where: { tripId } });
    expect(saved?.drawing).not.toContain('M10');

    await phone.shift('finish', { odometer: 999 }).expect(400);
    await phone.shift('finish', { odometer: 1040 }).expect(204);
    await phone.shift('finish', { odometer: 1050 }).expect(204);
    const [shift] = await api.client.driverShift.findMany({ where: { runId: ids.run } });
    expect(shift).toMatchObject({ startOdometer: 1000, endOdometer: 1040 });
    const run = await api.client.run.findUniqueOrThrow({ where: { id: ids.run } });
    expect(run.status).toBe('FINISHED');
  });

  describe('the trip log', () => {
    const log = async (from = TODAY, to = TODAY) =>
      tripLogSchema.parse(
        (await owner.get(path(`trip-log?from=${from}&to=${to}`)).expect(200)).body,
      );
    /** From the pickup to the end. The times do not matter here. */
    async function ride(tripId: string, pickup: object, dropoff: object) {
      await phone.step(tripId, 'ASSIGNED', 'EN_ROUTE').expect(204);
      await phone.step(tripId, 'EN_ROUTE', 'ARRIVED').expect(204);
      await phone.step(tripId, 'ARRIVED', 'ON_BOARD', pickup).expect(204);
      await phone.step(tripId, 'ON_BOARD', 'COMPLETED', dropoff).expect(204);
    }

    it('has the odometer, the signatures and the reason why nobody signed', async () => {
      const [signed, unsigned, empty, open] = [
        await addTrip(),
        await addTrip(),
        await addTrip(),
        await addTrip(),
      ];
      expect((await phone.work()).asksOdometer).toBe(true);
      await phone.shift('start', { odometer: 1000 }).expect(204);
      const signature = { signer: 'ESCORT', name: 'Ann Stone', drawing: DRAWING };
      await ride(signed, { odometer: 1005 }, { odometer: 1017, signature });
      const unsignedReason = 'Unable to sign: broken hand';
      await ride(unsigned, { odometer: 1020 }, { odometer: 1019, unsignedReason });
      await ride(empty, {}, {});

      const { company, sheets } = await log();
      expect(company.npi).toBeNull();
      expect(sheets).toMatchObject([
        {
          serviceDate: TODAY,
          driverName: 'Dan Driver',
          vehicle: { number: 'V-1', plate: 'ABC123' },
          shift: { startOdometer: 1000, endOdometer: null, signature: null },
          trips: [
            {
              id: signed,
              payerName: 'Golden Plan',
              pickupOdometer: 1005,
              dropoffOdometer: 1017,
              signature,
              gaps: [],
            },
            { id: unsigned, signature: null, unsignedReason, gaps: ['odometerOrder'] },
            { id: empty, gaps: ['pickupOdometer', 'dropoffOdometer', 'signature'] },
            { id: open, status: 'ASSIGNED', arrivedAt: null, gaps: [] },
          ],
        },
      ]);
      const saved = await api.client.trip.findUniqueOrThrow({ where: { id: unsigned } });
      expect(saved.unsignedReason).not.toContain('hand');
      expect((await opened(unsigned)).done.unsignedReason).toBe(unsignedReason);

      const charge = await owner.get(path(`charges/${signed}`)).expect(200);
      expect(openedChargeSchema.parse(charge.body).suggestion).toMatchObject({
        loadedMiles: '12.00',
        milesBy: 'odometer',
      });

      // The vehicle shows the same readings, so nobody enters them twice.
      const history = await owner.get(path(`vehicles/${ids.vehicle}/odometer`)).expect(200);
      expect(odometerHistorySchema.parse(history.body).readings).toMatchObject([
        { value: 1020, source: 'PICKUP', by: 'Dan Driver', distance: 1 },
        { value: 1019, source: 'DROPOFF', distance: 2 },
        { value: 1017, source: 'DROPOFF', distance: 12 },
        { value: 1005, source: 'PICKUP', day: TODAY, distance: 5 },
        { value: 1000, source: 'SHIFT_START', distance: null },
      ]);

      // A trip that is cancelled on the run stays in the log, with the note for the payer.
      await owner
        .post(path(`trips/${open}/step`))
        .send({ from: 'ASSIGNED', to: 'CANCELLED', note: 'Appointment moved' })
        .expect(200);
      await phone.shift('finish', { odometer: 1030, signature: 'M0 0"/>' }).expect(400);
      await phone.shift('finish', { odometer: 1030, signature: DRAWING }).expect(204);
      const [sheet] = (await log()).sheets;
      expect(sheet?.shift).toMatchObject({ endOdometer: 1030, signature: DRAWING });
      expect(sheet?.trips).toHaveLength(4);
      expect(sheet?.trips[3]).toMatchObject({
        id: open,
        cancelNote: 'Appointment moved',
        arrivedAt: null,
        gaps: [],
      });
      expect(sheet?.trips[3]?.status).toMatch(/CANCEL/);
      expect(sheet?.trips[3]?.cancelledAt).toEqual(expect.any(String));
      expect(sheet?.trips[0]).toMatchObject({ cancelledAt: null, cancelNote: null });
      const shift = await api.client.driverShift.findFirstOrThrow({ where: { companyId } });
      expect(shift.signature).not.toContain('M10');
    });

    it('takes readings only where they belong, and never asks when the company does not want it', async () => {
      const tripId = await addTrip();
      await phone.shift('start').expect(204);
      await phone.step(tripId, 'ASSIGNED', 'EN_ROUTE', { odometer: 5 }).expect(400);
      await phone.step(tripId, 'ASSIGNED', 'EN_ROUTE', { unsignedReason: 'x' }).expect(400);
      await api.client.companySettings.update({
        where: { companyId },
        data: { tripOdometer: false },
      });
      expect((await phone.work()).asksOdometer).toBe(false);
      await ride(tripId, {}, { unsignedReason: 'Passenger refused' });
      expect((await log()).sheets[0]?.trips[0]?.gaps).toEqual([]);
    });

    it('lets the office fill in a forgotten reading, with a reason', async () => {
      const tripId = await addTrip();
      await phone.shift('start').expect(204);
      await ride(tripId, {}, { odometer: 1200, unsignedReason: 'Passenger refused' });
      const { input, done, version } = await opened(tripId);
      const correct = (pickupOdometer: number) =>
        owner.post(path(`trips/${tripId}/correct-details`)).send({
          ...input,
          version,
          driverId: done.driverId,
          vehicleId: done.vehicleId,
          pickedUpAt: toLocalText(new Date(done.pickedUpAt ?? ''), TIMEZONE),
          droppedOffAt: toLocalText(new Date(done.droppedOffAt ?? ''), TIMEZONE),
          dropoffOdometer: 1200,
          pickupOdometer,
          unsignedReason: 'Signed on paper',
          reason: 'From the paper of the driver',
        });
      await correct(1201).expect(400);
      await correct(1190).expect(200);
      const after = await opened(tripId);
      expect(after.done).toMatchObject({
        pickupOdometer: 1190,
        dropoffOdometer: 1200,
        unsignedReason: 'Signed on paper',
      });
      const event = await api.client.auditEvent.findFirstOrThrow({
        where: { entityId: tripId, action: 'UPDATE', reason: 'From the paper of the driver' },
      });
      expect(event.after).toMatchObject({ pickupOdometer: 1190, unsignedReason: '[protected]' });
      expect(after.events.at(-1)?.note).toContain('– / 1200 → 1190 / 1200');
      expect((await log()).sheets[0]?.trips[0]).toMatchObject({ isCorrected: true, gaps: [] });
    });

    it('is for one week at most, and only for the own company', async () => {
      await addTrip();
      await owner.get(path('trip-log?from=2027-01-01&to=2027-01-08')).expect(400);
      expect((await log('2027-01-01', '2027-01-07')).sheets).toEqual([]);
      await phone.get(`trip-log?from=${TODAY}&to=${TODAY}`).expect(403);
      const other = await api.createCompany('log-stranger');
      const stranger = await api.join(other.token);
      await stranger.get(path(`trip-log?from=${TODAY}&to=${TODAY}`)).expect(404);
    });
  });

  it('keeps the odometer history of each vehicle, also when the vehicle changes', async () => {
    const other = await add('vehicles', {
      fleetNumber: 'V-2',
      plate: 'XYZ789',
      ambulatorySeats: 4,
      wheelchairPositions: 1,
      stretcherPositions: 0,
      hasLift: true,
      fuelType: 'GASOLINE',
      odometer: 100,
      status: 'ACTIVE',
    });
    const history = async (vehicleId: string) => {
      const response = await owner.get(path(`vehicles/${vehicleId}/odometer`)).expect(200);
      return odometerHistorySchema.parse(response.body);
    };
    expect(await history(ids.vehicle)).toEqual({ readings: [], hasMore: false });

    await phone.shift('start', { odometer: 5000 }).expect(204);
    await owner
      .put(path(`runs/${ids.run}/crew`))
      .send({ driverId: dan.driverId, vehicleId: other, reason: 'Broken lift' })
      .expect(204);
    // The end is read in the second vehicle, which has driven less.
    expect((await phone.work()).runs[0]?.shift?.startOdometer).toBeNull();
    await phone.shift('finish', { odometer: 160 }).expect(204);

    const cost = { vehicleId: ids.vehicle, cost: '50' };
    await add('fuel', { ...cost, filledOn: '2026-01-10', gallons: '15', odometer: 4800 });
    await add('maintenance', { ...cost, doneOn: '2026-01-12', service: 'Oil', odometer: 4700 });
    await add('maintenance', { ...cost, doneOn: '2026-01-13', service: 'Tires' });

    const by = 'Dan Driver';
    expect((await history(ids.vehicle)).readings).toEqual([
      { value: 5000, day: TODAY, source: 'SHIFT_START', by, distance: 300 },
      { value: 4700, day: '2026-01-12', source: 'MAINTENANCE', by: null, distance: -100 },
      { value: 4800, day: '2026-01-10', source: 'FUEL', by: null, distance: null },
    ]);
    expect((await history(other)).readings).toMatchObject([
      { value: 160, source: 'SHIFT_END', by, distance: 60 },
      { value: 100, source: 'VEHICLE', distance: null },
    ]);

    await phone.get(`vehicles/${other}/odometer`).expect(403);
    await owner.get(path(`vehicles/${randomUUID()}/odometer`)).expect(404);
  });

  it('shows on the board whether the driver has read the plan and its last change', async () => {
    const onBoard = async (runId = ids.run, date = TODAY) => {
      const body = (await owner.get(path(`board?date=${date}`)).expect(200)).body as unknown;
      return boardSchema.parse(body).runs.find(({ id }) => id === runId)?.unread;
    };
    const readPlan = async () => {
      const run = (await phone.work()).runs.find(({ id }) => id === ids.run);
      await phone.post(`driver/runs/${ids.run}/read`, { version: run?.version }).expect(204);
    };
    const trip = await addTrip();
    expect(await onBoard()).toEqual({ readAt: null });
    expect((await phone.work()).runs[0]?.readVersion).toBeNull();
    await readPlan();
    expect(await onBoard()).toBeNull();
    const [known] = (await phone.work()).runs;
    expect(known?.readVersion).toBe(known?.version);

    // The steps of the driver are no change of the plan.
    await phone.shift('start').expect(204);
    await phone.step(trip, 'ASSIGNED', 'EN_ROUTE').expect(204);
    expect(await onBoard()).toBeNull();

    const second = await addTrip();
    expect((await onBoard())?.readAt).toEqual(expect.any(String));
    await readPlan();
    expect(await onBoard()).toBeNull();
    await owner
      .post(path(`trips/${second}/step`))
      .send({ from: 'ASSIGNED', to: 'CANCELLED', note: 'Feels ill' })
      .expect(200);
    expect((await onBoard())?.readAt).toEqual(expect.any(String));

    // Another driver has not read it, and one without a login cannot.
    const eva = await driver('Eva');
    const other = await addRun({ driverId: eva.driverId });
    expect(await onBoard(other)).toEqual({ readAt: null });
    await phone.post(`driver/runs/${other}/read`, { version: 'x' }).expect(404);
    const driverId = await add('drivers', {
      firstName: 'Paper',
      lastName: 'Driver',
      urgentButton: false,
      status: 'ACTIVE',
    });
    expect(await onBoard(await addRun({ driverId }))).toBeNull();
    expect(await onBoard(await addRun({ driverId: null }))).toBeNull();

    // The plan of the next days is not finished yet.
    const tomorrow = new Date(Date.parse(TODAY) + 24 * 60 * 60_000).toISOString().slice(0, 10);
    expect(await onBoard(await addRun({ serviceDate: tomorrow }), tomorrow)).toBeNull();

    // A reading does not keep a run from being deleted.
    const planned = await addRun();
    await phone.post(`driver/runs/${planned}/read`, { version: 'x' }).expect(204);
    await owner.delete(path(`records/runs/${planned}`)).expect(204);
  });

  it('saves a step that is sent twice only once, and keeps the order of late steps', async () => {
    const tripId = await addTrip();
    await phone.shift('start', { secondsAgo: 600 }).expect(204);
    const requestId = randomUUID();
    await phone.step(tripId, 'ASSIGNED', 'EN_ROUTE', { requestId, secondsAgo: 300 }).expect(204);
    await phone.step(tripId, 'ASSIGNED', 'EN_ROUTE', { requestId, secondsAgo: 310 }).expect(204);
    // Measured as earlier than the step before it.
    await phone.step(tripId, 'EN_ROUTE', 'ARRIVED', { secondsAgo: 400 }).expect(204);
    const times = (await opened(tripId)).events
      .filter(({ toStatus }) => toStatus === 'EN_ROUTE' || toStatus === 'ARRIVED')
      .map(({ at }) => at);
    expect(times).toHaveLength(2);
    expect(times[1]).toBe(times[0]);

    // The office was faster.
    await owner
      .post(path(`trips/${tripId}/step`))
      .send({ from: 'ARRIVED', to: 'CANCELLED', note: 'Called' })
      .expect(200);
    expect(codeOf(await phone.step(tripId, 'ARRIVED', 'ON_BOARD').expect(409))).toBe(
      'changed_meanwhile',
    );
  });

  it('gives the proof that the payer wants for a no-show', async () => {
    const reasonFor = async (proof: {
      location: object | null;
      calledSecondsAgo: number | null;
    }) => {
      const tripId = await addTrip();
      // Planned now, so the driver is not late.
      const now = new Date();
      await api.client.trip.update({
        where: { id: tripId },
        data: { pickupAt: now, pickupUntil: now },
      });
      await phone.step(tripId, 'ASSIGNED', 'EN_ROUTE', { secondsAgo: 1200 }).expect(204);
      await phone
        .step(tripId, 'EN_ROUTE', 'ARRIVED', { secondsAgo: 900, location: proof.location })
        .expect(204);
      await phone.step(tripId, 'ARRIVED', 'NO_SHOW').expect(400);
      await phone
        .step(tripId, 'ARRIVED', 'NO_SHOW', {
          noShowReasonId: ids.reason,
          calledSecondsAgo: proof.calledSecondsAgo,
        })
        .expect(204);
      const charge = await owner.get(path(`charges/${tripId}`)).expect(200);
      return openedChargeSchema.parse(charge.body).notBilledReason;
    };
    await phone.shift('start', { secondsAgo: 3000 }).expect(204);
    expect(await reasonFor({ location: HERE, calledSecondsAgo: null })).toBe('proof_needed');
    expect(await reasonFor({ location: null, calledSecondsAgo: 60 })).toBe('proof_needed');
    expect(await reasonFor({ location: HERE, calledSecondsAgo: 60 })).toBeNull();
  });

  describe('the check before the shift', () => {
    const inspect = (change: object = {}) =>
      phone.post(`driver/runs/${ids.run}/inspection`, {
        phase: 'BEFORE',
        secondsAgo: 0,
        defects: [],
        note: null,
        isSafe: true,
        ...change,
      });
    const saveForm = (phase: string, change: object = {}) =>
      owner.put(path(`inspections/forms/${phase}`)).send({
        isActive: true,
        isRequired: true,
        items: ['BRAKES', 'LIFT'],
        questions: ['Is the oxygen holder fixed?'],
        ...change,
      });
    const day = async () =>
      inspectionDaySchema.parse(
        (await owner.get(path(`inspections/day?day=${TODAY}`)).expect(200)).body,
      );
    const changeVehicle = async (vehicleId: string) => {
      await api.client.run.update({ where: { id: ids.run }, data: { vehicleId } });
    };
    const addVehicle = () =>
      add('vehicles', {
        fleetNumber: 'V-2',
        plate: 'XYZ789',
        ambulatorySeats: 4,
        wheelchairPositions: 0,
        stretcherPositions: 0,
        hasLift: false,
        fuelType: 'GASOLINE',
        status: 'ACTIVE',
      });

    it('is possible before the start, and the start waits only when the company wants it', async () => {
      expect((await phone.work()).runs[0]).toMatchObject({
        vehicleId: ids.vehicle,
        inspected: [],
        needsCheck: false,
      });
      await saveForm('BEFORE').expect(204);
      const work = await phone.work();
      expect(work.runs[0]?.needsCheck).toBe(true);
      expect(work.forms[0]).toEqual({
        phase: 'BEFORE',
        items: ['BRAKES', 'LIFT'],
        questions: ['Is the oxygen holder fixed?'],
      });
      expect(codeOf(await phone.shift('start').expect(409))).toBe('inspection_missing');
      expect((await day()).runs).toMatchObject([
        { name: expect.any(String) as string, hasStarted: false, BEFORE: null, AFTER: null },
      ]);

      await inspect({ vehicleId: ids.vehicle }).expect(204);
      expect((await phone.work()).runs[0]).toMatchObject({ inspected: ['BEFORE'], shift: null });
      await phone.shift('start').expect(204);
      const { isRequired, phases, runs } = await day();
      expect({ isRequired, phases }).toEqual({ isRequired: true, phases: ['BEFORE', 'AFTER'] });
      expect(runs).toMatchObject([
        { hasStarted: true, BEFORE: { defects: 0, isSafe: true }, AFTER: null },
      ]);
    });

    it('keeps an unsafe vehicle from starting until it is repaired', async () => {
      await saveForm('BEFORE').expect(204);
      await inspect({
        ownDefects: ['Is the oxygen holder fixed?'],
        note: 'It is loose',
        isSafe: false,
      }).expect(204);
      expect((await phone.work()).runs[0]?.isUnsafe).toBe(true);
      await owner
        .post(path(`inspections/day/${ids.run}/start-without`))
        .send({ allowed: true })
        .expect(204);
      expect(codeOf(await phone.shift('start').expect(409))).toBe('vehicle_unsafe');

      const open = inspectionPageSchema.parse(
        (await owner.get(path('inspections?show=OPEN')).expect(200)).body,
      );
      expect(open.items).toMatchObject([
        { defects: [], ownDefects: ['Is the oxygen holder fixed?'], note: 'It is loose' },
      ]);
      await owner
        .post(path(`inspections/${open.items[0]?.id}/resolve`))
        .send({ resolution: 'New holder' })
        .expect(204);
      expect((await phone.work()).runs[0]?.isUnsafe).toBe(false);
      await phone.shift('start').expect(204);
    });

    it('belongs to the vehicle, so another one needs a new check', async () => {
      await saveForm('BEFORE').expect(204);
      await inspect().expect(204);
      const second = await addVehicle();
      await changeVehicle(second);
      expect((await phone.work()).runs[0]?.inspected).toEqual([]);
      expect(codeOf(await phone.shift('start').expect(409))).toBe('inspection_missing');
      // Sent again by the phone: it is saved already.
      await inspect({ vehicleId: ids.vehicle }).expect(204);
      expect(codeOf(await inspect({ vehicleId: randomUUID() }).expect(409))).toBe(
        'vehicle_changed',
      );
      await inspect({ vehicleId: second }).expect(204);
      await phone.shift('start').expect(204);
    });

    it('is not needed when the office lets the driver start without it', async () => {
      await saveForm('BEFORE').expect(204);
      const allow = (allowed: boolean, by = owner) =>
        by.post(path(`inspections/day/${ids.run}/start-without`)).send({ allowed });
      await phone.post(`inspections/day/${ids.run}/start-without`, { allowed: true }).expect(403);
      await allow(true).expect(204);
      expect((await day()).runs[0]?.uncheckedBy).not.toBeNull();
      expect((await phone.work()).runs[0]?.needsCheck).toBe(false);
      await allow(false).expect(204);
      expect(codeOf(await phone.shift('start').expect(409))).toBe('inspection_missing');
      await allow(true).expect(204);
      await phone.shift('start').expect(204);
    });

    it('follows the forms of the company', async () => {
      await saveForm('BEFORE', { items: [], questions: [] }).expect(400);
      await saveForm('BEFORE', { questions: ['Same', 'Same'] }).expect(400);
      await saveForm('NEVER').expect(400);
      await phone.get('inspections/forms').expect(403);
      // Only the check before the shift can be required.
      await saveForm('AFTER').expect(204);
      await saveForm('BEFORE', { isActive: false }).expect(204);
      const forms = inspectionFormsSchema.parse(
        (await owner.get(path('inspections/forms')).expect(200)).body,
      );
      expect(forms).toMatchObject([
        { phase: 'BEFORE', isActive: false, isRequired: false },
        { phase: 'AFTER', isActive: true, isRequired: false },
      ]);
      expect((await phone.work()).forms.map(({ phase }) => phase)).toEqual(['AFTER']);
      expect((await day()).phases).toEqual(['AFTER']);
      await phone.shift('start').expect(204);
    });

    it('shows the day only to people who may see runs and vehicles', async () => {
      const response = await owner
        .post(path('team/invitations'))
        .send(invitation(null, { role: 'EMPLOYEE', permissions: ['vehicles:view'] }))
        .expect(201);
      const mechanic = await api.join(createdInvitationSchema.parse(response.body).token);
      await mechanic.get(path(`inspections/day?day=${TODAY}`)).expect(403);
      await mechanic.get(path('inspections/forms')).expect(200);
      await mechanic.put(path('inspections/forms/BEFORE')).send({}).expect(403);
    });
  });

  it('saves the check of the vehicle, and an unsafe one is a problem on the board', async () => {
    const inspect = (change: object = {}) =>
      phone.post(`driver/runs/${ids.run}/inspection`, {
        phase: 'BEFORE',
        secondsAgo: 0,
        defects: [],
        note: null,
        isSafe: true,
        ...change,
      });
    expect(codeOf(await inspect({ phase: 'AFTER' }).expect(409))).toBe('shift_not_started');
    await phone.shift('start').expect(204);
    await inspect({ isSafe: false }).expect(400);
    await inspect({ defects: ['BRAKES'] }).expect(400);
    await inspect({ defects: ['BRAKES', 'BRAKES'], note: 'x' }).expect(400);
    await inspect().expect(204);
    // Sent again: the first one counts.
    await inspect({ defects: ['HORN'], note: 'Silent' }).expect(204);
    await inspect({
      phase: 'AFTER',
      defects: ['BRAKES', 'LIFT'],
      note: 'Brakes pull to the left',
      isSafe: false,
    }).expect(204);
    expect((await phone.work()).runs[0]?.shift?.inspected.toSorted()).toEqual(['AFTER', 'BEFORE']);

    const list = async (show: string) =>
      inspectionPageSchema.parse(
        (await owner.get(path(`inspections?show=${show}`)).expect(200)).body,
      );
    expect((await list('ALL')).total).toBe(2);
    const [open] = (await list('OPEN')).items;
    expect(open).toMatchObject({
      vehicleName: 'V-1 ABC123',
      driverName: 'Dan Driver',
      phase: 'AFTER',
      defects: ['BRAKES', 'LIFT'],
      isSafe: false,
    });
    const overview = overviewSchema.parse((await owner.get(path('overview')).expect(200)).body);
    expect(overview.problems).toMatchObject([
      { type: 'BREAKDOWN', description: 'Brakes pull to the left' },
    ]);

    const resolve = () =>
      owner.post(path(`inspections/${open?.id}/resolve`)).send({ resolution: 'New brake pads' });
    await phone.post(`inspections/${open?.id}/resolve`, { resolution: 'x' }).expect(403);
    await resolve().expect(204);
    expect(codeOf(await resolve().expect(409))).toBe('already_resolved');
    expect((await list('OPEN')).total).toBe(0);
    expect((await list('DEFECTS')).items[0]).toMatchObject({
      resolution: 'New brake pads',
      resolvedBy: 'Test Person',
    });
  });

  it('keeps drivers apart and allows one open shift', async () => {
    const tripId = await addTrip();
    const eve = await driver('Eve');
    const evePhone = await Phone.login(eve.email);
    expect((await evePhone.work()).runs).toEqual([]);
    await evePhone.shift('start').expect(404);
    await evePhone.step(tripId, 'ASSIGNED', 'EN_ROUTE').expect(404);

    const second = await addRun();
    const tomorrow = new Date(Date.parse(TODAY) + 86_400_000).toISOString().slice(0, 10);
    const later = await addRun({ serviceDate: tomorrow });
    const noVehicle = await addRun({ vehicleId: null });
    expect((await phone.work()).runs).toHaveLength(4);
    expect(codeOf(await phone.shift('start', {}, later).expect(409))).toBe('run_other_day');
    expect(codeOf(await phone.shift('start', {}, noVehicle).expect(409))).toBe(
      'run_without_vehicle',
    );
    await phone.shift('start').expect(204);
    expect(codeOf(await phone.shift('start', {}, second).expect(409))).toBe('shift_open');

    // The office gives the run to Eve: Dan is free for the next one, and Eve goes on.
    await owner
      .put(path(`runs/${ids.run}/crew`))
      .send({ driverId: eve.driverId, vehicleId: ids.vehicle, reason: 'Dan is ill' })
      .expect(204);
    await phone.step(tripId, 'ASSIGNED', 'EN_ROUTE').expect(404);
    await phone.shift('start', {}, second).expect(204);
    await evePhone.shift('start').expect(204);
    await evePhone.step(tripId, 'ASSIGNED', 'EN_ROUTE').expect(204);
  });

  it('records where the driver is, only during the shift, and shows it on the board', async () => {
    const at = (secondsAgo: number, change: object = {}) => ({
      ...HERE,
      id: randomUUID(),
      secondsAgo,
      ...change,
    });
    const send = (positions: object[], from = phone, runId = ids.run) =>
      from.post(`driver/runs/${runId}/positions`, { positions });
    const shiftOnBoard = async () =>
      boardSchema
        .parse((await owner.get(path(`board?date=${TODAY}`)).expect(200)).body)
        .runs.find(({ id }) => id === ids.run)?.shift;
    const saved = () => api.client.driverPosition.findMany({ where: { companyId } });

    expect(codeOf(await send([at(0)]).expect(409))).toBe('shift_not_started');
    expect(await shiftOnBoard()).toBeNull();
    const page = await api.listen(owner, companyId);
    await phone.shift('start', { secondsAgo: 3600 }).expect(204);
    expect(await shiftOnBoard()).toEqual({ startedMinutesAgo: 60, position: null });

    const newest = at(130, { latitude: 34.2, speed: 31.5 });
    await send([newest, at(600), at(7200)]).expect(204);
    await send([at(0, { speed: 400 })]).expect(400);
    // The start of the shift is news for the office. Positions come too often for that.
    expect(page.changes()).toBe(1);
    // The answer was lost, so the phone sends it again together with the next one.
    await send([newest, at(300)]).expect(204);
    expect(await saved()).toHaveLength(3);
    // Older apps send no speed.
    expect((await saved()).map(({ speed }) => speed).sort()).toEqual([31.5, null, null]);
    expect(await shiftOnBoard()).toEqual({
      startedMinutesAgo: 60,
      position: { latitude: 34.2, longitude: HERE.longitude, accuracy: 12, minutesAgo: 2 },
    });

    await send([]).expect(400);
    await send([at(0, { latitude: 91 })]).expect(400);
    await send(Array.from({ length: 201 }, () => at(0))).expect(400);
    const other = await Phone.login((await driver('Eve')).email);
    expect(codeOf(await send([at(0)], other).expect(409))).toBe('shift_not_started');
    await owner
      .post(path(`driver/runs/${ids.run}/positions`))
      .send({ positions: [] })
      .expect(403);

    // What waited on the phone still arrives after the shift. Later positions are private.
    await phone.shift('finish', { secondsAgo: 60 }).expect(204);
    await send([at(90), at(10)]).expect(204);
    expect(await saved()).toHaveLength(4);
    expect(await shiftOnBoard()).toBeNull();
  });
});
