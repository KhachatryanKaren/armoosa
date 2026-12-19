import {
  assignedManySchema,
  boardSchema,
  createdInvitationSchema,
  coverageSchema,
  openedTripSchema,
  overviewSchema,
  passengerRideSchema,
  RECORD_KINDS,
  recordDefinition,
  recordOptionsSchema,
  recordPageSchema,
  recordSchema,
  runSuggestionsSchema,
  tripPageSchema,
  tripSchema,
  type RecordKind,
  type Trip,
} from '@armoosa/contracts';
import { PRESET_NAMES, PRESETS, toLocalText, type Permission } from '@armoosa/domain';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { NO_AMBULANCE, NO_CLAIMS, startTestApi, type Browser, type TestApi } from '../testing.js';

const DAY = '2027-01-20';
const NEXT_DAY = '2027-01-21';

describe('trips', () => {
  let api: TestApi;
  let owner: Browser;
  let companyId: string;
  let companyNumber = 0;
  let ids: Record<'member' | 'walking' | 'wheelchair' | 'payer' | 'authorization', string>;

  const path = (rest: string, company = companyId) => `/api/v1/companies/${company}/${rest}`;

  async function add(kind: RecordKind, fields: object): Promise<string> {
    const response = await owner.post(path(`records/${kind}`)).send(fields);
    expect(response.status, `${kind}: ${JSON.stringify(response.body)}`).toBe(201);
    return recordSchema.parse(response.body).id;
  }

  const tripInput = (change: object = {}) => ({
    memberId: ids.member,
    serviceDate: DAY,
    willCall: false,
    pickupTime: '09:00',
    appointmentTime: '10:00',
    pickupLabel: 'Home',
    pickupAddress: '1 Main St, Glendale',
    dropoffLabel: 'Clinic',
    dropoffAddress: '2 Oak Ave, Burbank',
    stops: [],
    levelOfServiceId: ids.walking,
    escorts: 0,
    careAttendants: 0,
    notes: 'Gate code 1234',
    returnTrip: 'NONE',
    ...change,
  });

  async function createTrip(change: object = {}): Promise<Trip> {
    const response = await owner.post(path('trips')).send(tripInput(change));
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    const [trip] = z.array(tripSchema).parse(response.body);
    return trip ?? expect.fail('no trip');
  }

  const createVehicle = (fleetNumber: string, change: object = {}) =>
    add('vehicles', {
      fleetNumber,
      plate: `P${fleetNumber}`,
      ambulatorySeats: 3,
      wheelchairPositions: 1,
      stretcherPositions: 0,
      hasLift: true,
      fuelType: 'GASOLINE',
      status: 'ACTIVE',
      ...change,
    });

  const runInput = (name: string, change: object = {}) => ({
    name,
    serviceDate: DAY,
    startTime: '06:00',
    endTime: '14:00',
    attendants: 0,
    status: 'PLANNED',
    ...change,
  });
  const createRun = (name: string, change: object = {}) => add('runs', runInput(name, change));

  const assign = (tripId: string, runId: string | null, by = owner) =>
    by.put(path(`trips/${tripId}/run`)).send({ runId });
  const step = (tripId: string, from: string, to: string, more: object = {}, by = owner) =>
    by.post(path(`trips/${tripId}/step`)).send({ from, to, ...more });

  const codeOf = (body: unknown) =>
    z.object({ error: z.object({ code: z.string() }) }).parse(body).error.code;
  const board = async (date = DAY) =>
    boardSchema.parse((await owner.get(path(`board?date=${date}`)).expect(200)).body);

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
    const company = await api.createCompany(`trips-${companyNumber}`);
    companyId = company.companyId;
    owner = await api.join(company.token);

    const level = {
      capacityUnits: 1,
      requiresAttendant: false,
      isAmbulance: false,
      sortOrder: 0,
      status: 'ACTIVE',
    };
    const walking = await add('levelsOfService', {
      ...level,
      name: 'Ambulatory',
      positionType: 'AMBULATORY',
      requiresLift: false,
    });
    const wheelchair = await add('levelsOfService', {
      ...level,
      name: 'Wheelchair',
      positionType: 'WHEELCHAIR',
      requiresLift: true,
    });
    const payer = await add('payers', {
      name: 'Medicaid',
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
    const member = await add('members', {
      firstName: 'Mary',
      lastName: 'Stone',
      sex: 'FEMALE',
      requiresAttendant: false,
      escorts: 0,
      careAttendants: 0,
      status: 'ACTIVE',
    });
    const authorization = await add('authorizations', {
      ...NO_AMBULANCE,
      memberId: member,
      payerId: payer,
      number: 'A-1',
      validFrom: DAY,
      validTo: DAY,
      tripsAuthorized: 1,
    });
    ids = { member, walking, wheelchair, payer, authorization };
  });

  it('creates a trip in the time of the company, with a way back', async () => {
    const response = await owner
      .post(path('trips'))
      .send(tripInput({ returnTrip: 'WILL_CALL' }))
      .expect(201);
    const [there, back] = z.array(tripSchema).parse(response.body);
    expect(there).toMatchObject({
      number: 1,
      status: 'SCHEDULED',
      memberName: 'Mary Stone',
      // 09:00 in Los Angeles, with the 15-minute window of the company.
      pickupAt: '2027-01-20T17:00:00.000Z',
      pickupUntil: '2027-01-20T17:15:00.000Z',
      appointmentAt: '2027-01-20T18:00:00.000Z',
    });
    expect(back).toMatchObject({
      number: 2,
      status: 'WILL_CALL',
      pickupAt: null,
      pickupAddress: '2 Oak Ave, Burbank',
      dropoffAddress: '1 Main St, Glendale',
    });
  });

  it('encrypts notes and returns the same form values', async () => {
    const { id } = await createTrip();
    const opened = openedTripSchema.parse((await owner.get(path(`trips/${id}`))).body);
    expect(opened.input).toMatchObject({ pickupTime: '09:00', notes: 'Gate code 1234' });
    expect(opened.names[ids.member]).toBe('Mary Stone');

    const row = await api.client.trip.findUniqueOrThrow({ where: { id } });
    expect(row.notes).toMatch(/^v1\./);
    const events = await api.client.auditEvent.findMany({ where: { companyId } });
    expect(JSON.stringify(events)).not.toContain('Gate code');

    await owner
      .put(path(`trips/${id}`))
      .send(opened.input)
      .expect(200);
    const again = openedTripSchema.parse((await owner.get(path(`trips/${id}`))).body);
    expect(again).toEqual({ ...opened, version: again.version });
  });

  it.each([
    [{ pickupTime: '' }, 'pickupTime'],
    [{ appointmentTime: '08:00' }, 'appointmentTime'],
    [{ returnTrip: 'TIMED' }, 'returnTime'],
    [{ returnTrip: 'TIMED', returnTime: '08:00' }, 'returnTime'],
    [
      { pickupTime: '09:00', appointmentTime: '10:00', returnTrip: 'TIMED', returnTime: '09:30' },
      'returnTime',
    ],
    [{ pickupAddress: ' ' }, 'pickupAddress'],
    [{ stops: [{ address: 'Elm St' }, { address: '' }] }, 'stops.1.address'],
    [{ stops: Array.from({ length: 6 }, () => ({ address: 'Elm St' })) }, 'stops'],
    [{ serviceDate: '2003-01-01', memberId: 'x' }, 'memberId'],
  ])('refuses a wrong plan: %o', async (change, field) => {
    const response = await owner.post(path('trips')).send(tripInput(change)).expect(400);
    expect(response.body).toHaveProperty(['error', 'fields', field]);
  });

  it('keeps stops on the way in order', async () => {
    const facilityId = await add('facilities', {
      name: 'Corner Pharmacy',
      type: 'PHARMACY',
      street: '5 Elm St',
      city: 'Glendale',
      state: 'CA',
      zip: '91203',
      status: 'ACTIVE',
    });
    const pharmacy = { facilityId, label: 'Pharmacy', address: '5 Elm St, Glendale' };
    const bank = { facilityId: null, label: null, address: '7 Pine Rd, Glendale' };
    const response = await owner
      .post(path('trips'))
      .send(tripInput({ stops: [pharmacy, bank], returnTrip: 'WILL_CALL' }))
      .expect(201);
    const [there, back] = z.array(tripSchema).parse(response.body);
    expect(there?.stops.map(({ address }) => address)).toEqual([pharmacy.address, bank.address]);
    expect(back?.stops).toEqual([]);

    const open = async () =>
      openedTripSchema.parse((await owner.get(path(`trips/${there?.id}`)).expect(200)).body);
    const opened = await open();
    expect(opened.input.stops).toEqual([pharmacy, bank]);
    expect(opened.names[facilityId]).toBe('Corner Pharmacy');
    const found = await owner.get(path('trips?search=pine')).expect(200);
    expect(tripPageSchema.parse(found.body).items.map(({ id }) => id)).toEqual([there?.id]);

    const save = (stops: object[]) =>
      owner.put(path(`trips/${there?.id}`)).send({ ...opened.input, stops });
    await save([bank, pharmacy]).expect(200);
    expect((await open()).input.stops).toEqual([bank, pharmacy]);
    await save([]).expect(200);
    expect((await open()).input.stops).toEqual([]);

    const changes = await api.client.auditEvent.findMany({
      where: { companyId, entityType: 'trip', action: 'UPDATE' },
      orderBy: { id: 'asc' },
    });
    expect(changes.map(({ before, after }) => ({ before, after }))).toEqual([
      {
        before: { stops: 'Pharmacy, 5 Elm St, Glendale → 7 Pine Rd, Glendale' },
        after: { stops: '7 Pine Rd, Glendale → Pharmacy, 5 Elm St, Glendale' },
      },
      {
        before: { stops: '7 Pine Rd, Glendale → Pharmacy, 5 Elm St, Glendale' },
        after: { stops: null },
      },
    ]);

    const other = await api.createCompany(`foreign-stop-${companyNumber}`);
    const stranger = await api.join(other.token);
    const foreign = await stranger
      .post(path('records/facilities', other.companyId))
      .send({ name: 'Other', type: 'CLINIC', status: 'ACTIVE' });
    const foreignId = recordSchema.parse(foreign.body).id;
    await save([{ ...bank, facilityId: foreignId }]).expect(400);
  });

  it('goes through the whole day and remembers every step', async () => {
    const vehicleId = await createVehicle('1');
    const runId = await createRun('Morning', { vehicleId });
    const { id } = await createTrip();

    expect((await board()).unassigned).toHaveLength(1);
    await assign(id, runId).expect(200);
    const assigned = await board();
    expect(assigned.unassigned).toEqual([]);
    expect(assigned.runs[0]).toMatchObject({ warnings: ['no_driver'], trips: [{ id }] });

    await step(id, 'ASSIGNED', 'EN_ROUTE').expect(200);
    await step(id, 'EN_ROUTE', 'ARRIVED').expect(200);
    await step(id, 'ARRIVED', 'ON_BOARD').expect(200);
    expect(codeOf((await step(id, 'ON_BOARD', 'CANCELLED').expect(409)).body)).toBe(
      'step_not_allowed',
    );
    await step(id, 'ON_BOARD', 'COMPLETED').expect(200);

    const { events, input } = openedTripSchema.parse((await owner.get(path(`trips/${id}`))).body);
    expect(events.map(({ toStatus }) => toStatus)).toEqual([
      'SCHEDULED',
      'ASSIGNED',
      'EN_ROUTE',
      'ARRIVED',
      'ON_BOARD',
      'COMPLETED',
    ]);
    expect(
      codeOf(
        (
          await owner
            .put(path(`trips/${id}`))
            .send(input)
            .expect(409)
        ).body,
      ),
    ).toBe('trip_started');
    expect(codeOf((await assign(id, null).expect(409)).body)).toBe('trip_started');
  });

  it('refuses a step when somebody was faster', async () => {
    const { id } = await createTrip();
    await step(id, 'SCHEDULED', 'CANCELLED', { note: 'Feels ill' }).expect(200);
    expect(codeOf((await step(id, 'SCHEDULED', 'CANCELLED').expect(409)).body)).toBe(
      'changed_meanwhile',
    );
  });

  it('marks a late cancellation', async () => {
    const soon = await createTrip();
    await api.client.trip.update({
      where: { id: soon.id },
      data: { pickupAt: new Date(Date.now() + 60 * 60 * 1000) },
    });
    const cancelled = await step(soon.id, 'SCHEDULED', 'CANCELLED').expect(200);
    expect(tripSchema.parse(cancelled.body).status).toBe('LATE_CANCEL');
  });

  it('asks for a reason of a no-show', async () => {
    const reasonId = await add('noShowReasons', {
      code: 'X',
      label: 'Not there',
      billable: true,
      sortOrder: 0,
      status: 'ACTIVE',
    });
    const { id } = await createTrip();
    await assign(id, await createRun('Morning')).expect(200);
    await step(id, 'ASSIGNED', 'EN_ROUTE').expect(200);
    await step(id, 'EN_ROUTE', 'ARRIVED').expect(200);
    await step(id, 'ARRIVED', 'NO_SHOW').expect(400);
    await step(id, 'ARRIVED', 'NO_SHOW', { noShowReasonId: reasonId }).expect(200);
  });

  it('releases a will-call with a pickup time', async () => {
    const { id } = await createTrip({ willCall: true, pickupTime: '', appointmentTime: '' });
    expect((await board()).willCalls).toHaveLength(1);
    await step(id, 'WILL_CALL', 'SCHEDULED').expect(400);
    const released = await step(id, 'WILL_CALL', 'SCHEDULED', { pickupTime: '11:30' }).expect(200);
    expect(tripSchema.parse(released.body).pickupAt).toBe('2027-01-20T19:30:00.000Z');
  });

  describe('people who plan trips without access to members', () => {
    it('find a passenger and get only what the trip needs', async () => {
      const dispatcher = await employee([...PRESETS.dispatcher]);
      const choices = await dispatcher.get(path('records/members/options')).expect(200);
      expect(recordOptionsSchema.parse(choices.body)).toHaveLength(1);

      const answer = await dispatcher.get(path(`passengers/${ids.member}/ride`)).expect(200);
      expect(Object.keys(answer.body as object).sort()).toEqual(
        Object.keys(passengerRideSchema.shape).sort(),
      );
      const read = { entityType: 'member', entityId: ids.member, action: 'READ' } as const;
      expect(await api.client.auditEvent.count({ where: read })).toBe(1);
      await dispatcher.post(path('trips')).send(tripInput()).expect(201);

      await dispatcher.get(path('records/members')).expect(403);
      await dispatcher.get(path(`records/members/${ids.member}`)).expect(403);
    });

    it('is closed for people who do not plan trips', async () => {
      const mechanic = await employee([...PRESETS.fleetManager]);
      await mechanic.get(path('records/members/options')).expect(403);
      await mechanic.get(path(`passengers/${ids.member}/ride`)).expect(403);
      const query = `payerId=${ids.payer}&day=${DAY}`;
      await mechanic.get(path(`passengers/${ids.member}/coverage?${query}`)).expect(403);
    });

    it('never belong to another company', async () => {
      const other = await api.createCompany('other-passengers');
      const stranger = await api.join(other.token);
      const ride = `passengers/${ids.member}/ride`;
      await stranger.get(path(ride)).expect(404);
      await stranger.get(path(ride, other.companyId)).expect(404);
    });
  });

  it('lists the next runs first when only today and later are wanted', async () => {
    await createRun('Tomorrow', { serviceDate: NEXT_DAY });
    await createRun('First');
    await createRun('Long ago', { serviceDate: '2020-01-20' });
    const names = async (period: string) => {
      const response = await owner.get(path(`records/runs?period=${period}`)).expect(200);
      return recordPageSchema.parse(response.body).items.map(({ name }) => name);
    };
    expect(await names('UPCOMING')).toEqual(['First', 'Tomorrow']);
    expect(await names('ALL')).toEqual(['Tomorrow', 'First', 'Long ago']);
  });

  it.each(PRESET_NAMES)('lets the ready-made job %s fill in its forms', async (name) => {
    const person = await employee([...PRESETS[name]]);
    const allowed: readonly Permission[] = PRESETS[name];
    for (const kind of RECORD_KINDS) {
      const { area, references } = recordDefinition(kind);
      if (allowed.includes(`${area}:edit` as Permission)) {
        for (const target of Object.values(references ?? {})) {
          await person.get(path(`records/${target}/options`)).expect(200);
        }
      }
    }
  });

  describe('assignment', () => {
    it('refuses a vehicle without a lift, a full vehicle and another day', async () => {
      const noLift = await createRun('No lift', {
        vehicleId: await createVehicle('1', { hasLift: false }),
      });
      const small = await createRun('Small', {
        vehicleId: await createVehicle('2', { ambulatorySeats: 1 }),
      });
      const tomorrow = await createRun('Tomorrow', { serviceDate: NEXT_DAY });
      const wheelchair = await createTrip({ levelOfServiceId: ids.wheelchair });
      const family = await createTrip({ escorts: 2 });

      expect(codeOf((await assign(wheelchair.id, noLift).expect(409)).body)).toBe('needs_lift');
      expect(codeOf((await assign(family.id, small).expect(409)).body)).toBe('does_not_fit');
      expect(codeOf((await assign(family.id, tomorrow).expect(409)).body)).toBe('other_day');
      // A refused assignment leaves nothing behind.
      expect((await board()).unassigned).toHaveLength(2);
      expect(await api.client.tripEvent.count({ where: { tripId: family.id } })).toBe(1);
    });

    it('shows how many trips of an authorization are left', async () => {
      const left = async () => {
        const response = await owner.get(path('records/authorizations')).expect(200);
        return recordPageSchema.parse(response.body).items.map(({ tripsLeft }) => tripsLeft);
      };
      expect(await left()).toEqual([1]);
      const trip = await createTrip({ payerId: ids.payer, authorizationId: ids.authorization });
      expect(await left()).toEqual([1]);
      await assign(trip.id, await createRun('Morning')).expect(200);
      expect(await left()).toEqual([0]);
    });

    it('tells the form which authorization a passenger can use on a day', async () => {
      const coverage = async (day = DAY) => {
        const url = path(`passengers/${ids.member}/coverage?payerId=${ids.payer}&day=${day}`);
        return coverageSchema.parse((await owner.get(url).expect(200)).body);
      };
      const valid = [{ id: ids.authorization, number: 'A-1' }];
      expect(await coverage()).toEqual({ needsAuthorization: true, authorizations: valid });
      expect((await coverage('2035-01-01')).authorizations).toEqual([]);

      const covered = { payerId: ids.payer, authorizationId: ids.authorization };
      const { id } = await createTrip(covered);
      expect((await coverage()).authorizations).toEqual(valid);
      await assign(id, await createRun('Morning')).expect(200);
      expect((await coverage()).authorizations).toEqual([]);

      const open = async (trip: string) =>
        openedTripSchema.parse((await owner.get(path(`trips/${trip}`)).expect(200)).body);
      expect((await open(id)).needsAuthorization).toBe(true);
      expect((await open((await createTrip()).id)).needsAuthorization).toBe(false);
    });

    it('needs a valid authorization and counts its trips', async () => {
      const runId = await createRun('Morning');
      const payer = { payerId: ids.payer };
      const without = await createTrip(payer);
      const first = await createTrip({ ...payer, authorizationId: ids.authorization });
      const second = await createTrip({ ...payer, authorizationId: ids.authorization });

      expect(codeOf((await assign(without.id, runId).expect(409)).body)).toBe(
        'authorization_missing',
      );
      await assign(first.id, runId).expect(200);
      expect(codeOf((await assign(second.id, runId).expect(409)).body)).toBe(
        'authorization_used_up',
      );
      await assign(first.id, null).expect(200);
      await assign(second.id, runId).expect(200);
    });

    it('takes a trip off its run when the day changes', async () => {
      const runId = await createRun('Morning');
      const { id } = await createTrip();
      await assign(id, runId).expect(200);
      const moved = await owner
        .put(path(`trips/${id}`))
        .send(tripInput({ serviceDate: NEXT_DAY }))
        .expect(200);
      expect(tripSchema.parse(moved.body)).toMatchObject({ status: 'SCHEDULED', runId: null });
    });

    it('does not move or delete a run that has trips', async () => {
      const runId = await createRun('Morning');
      const { id } = await createTrip();
      await assign(id, runId).expect(200);
      const url = path(`records/runs/${runId}`);
      const moved = await owner
        .put(url)
        .send(runInput('Morning', { serviceDate: NEXT_DAY }))
        .expect(409);
      expect(codeOf(moved.body)).toBe('used_elsewhere');
      expect(codeOf((await owner.delete(url).expect(409)).body)).toBe('in_use');
    });
  });

  describe('many trips at once', () => {
    const suggestions = async (date = DAY) => {
      const response = await owner.get(path(`board/suggestions?date=${date}`)).expect(200);
      return runSuggestionsSchema.parse(response.body).items;
    };
    const assignMany = async (pairs: readonly (readonly [string, string])[]) => {
      const items = pairs.map(([tripId, runId]) => ({ tripId, runId }));
      const response = await owner.post(path('board/assign')).send({ items }).expect(200);
      return assignedManySchema.parse(response.body);
    };
    const crew = async (number: string) => ({
      vehicleId: await createVehicle(number),
      driverId: await add('drivers', {
        firstName: 'Carlos',
        lastName: number,
        urgentButton: false,
        status: 'ACTIVE',
      }),
    });

    it('suggests a run for each trip and saves what the person accepts', async () => {
      const runId = await createRun('Morning', await crew('1'));
      await createRun('Without a crew');
      const first = await createTrip({ returnTrip: 'WILL_CALL' });
      const together = await createTrip({ pickupTime: '09:10' });
      const other = await createTrip({ pickupAddress: '9 Far Rd, Malibu' });
      const forbidden = await createTrip({ payerId: ids.payer });
      const none = { runId: null, reason: null, problem: null };
      expect(await suggestions()).toEqual([
        { tripId: first.id, runId, reason: 'free', problem: null },
        { tripId: other.id, ...none },
        { tripId: forbidden.id, ...none, problem: 'authorization_missing' },
        { tripId: together.id, runId, reason: 'shared', problem: null },
      ]);
      expect((await board()).unassigned).toHaveLength(4);

      expect(
        await assignMany([
          [first.id, runId],
          [together.id, runId],
          [forbidden.id, runId],
        ]),
      ).toEqual({
        assigned: 2,
        refused: [{ tripId: forbidden.id, problem: 'authorization_missing' }],
      });
      const { runs, unassigned } = await board();
      expect(runs.find(({ id }) => id === runId)?.trips.map(({ id }) => id)).toEqual([
        first.id,
        together.id,
      ]);
      expect(unassigned.map(({ id }) => id)).toEqual([other.id, forbidden.id]);
      const { events } = openedTripSchema.parse(
        (await owner.get(path(`trips/${first.id}`)).expect(200)).body,
      );
      expect(events.map(({ toStatus, note }) => [toStatus, note])).toContainEqual([
        'ASSIGNED',
        '– → Morning',
      ]);
    });

    it('refuses only the trips that are not allowed', async () => {
      const runId = await createRun('Morning', {
        vehicleId: await createVehicle('1', { hasLift: false }),
      });
      const tomorrow = await createRun('Tomorrow', { serviceDate: NEXT_DAY });
      const covered = { payerId: ids.payer, authorizationId: ids.authorization };
      const [one, two, chair, later, taken, lost] = [
        await createTrip(covered),
        await createTrip(covered),
        await createTrip({ levelOfServiceId: ids.wheelchair }),
        await createTrip(),
        await createTrip(),
        await createTrip(),
      ];
      const second = await createRun('Second');
      await assign(taken.id, second).expect(200);
      const problems = (await suggestions()).map(({ problem }) => problem);
      expect(problems.filter((problem) => problem === 'authorization_used_up')).toHaveLength(1);

      expect(
        await assignMany([
          [one.id, runId],
          [two.id, runId],
          [chair.id, runId],
          [later.id, tomorrow],
          [taken.id, runId],
          [lost.id, crypto.randomUUID()],
        ]),
      ).toEqual({
        assigned: 1,
        refused: [
          { tripId: two.id, problem: 'authorization_used_up' },
          { tripId: chair.id, problem: 'needs_lift' },
          { tripId: later.id, problem: 'other_day' },
          { tripId: taken.id, problem: 'changed_meanwhile' },
          { tripId: lost.id, problem: 'not_found' },
        ],
      });
      const { runs } = await board();
      expect(runs.find(({ id }) => id === second)?.trips.map(({ id }) => id)).toEqual([taken.id]);
    });

    it('suggests nothing for a day that is over', async () => {
      await createRun('Old', { ...(await crew('1')), serviceDate: '2026-01-20' });
      const { id } = await createTrip({ serviceDate: '2026-01-20' });
      expect(await suggestions('2026-01-20')).toEqual([
        { tripId: id, runId: null, reason: null, problem: null },
      ]);
    });

    it('needs the right to dispatch and never touches another company', async () => {
      const trip = await createTrip();
      const runId = await createRun('Morning');
      const items = [{ tripId: trip.id, runId }];
      const viewer = await employee(['dispatch:view']);
      await viewer.get(path(`board/suggestions?date=${DAY}`)).expect(403);
      await viewer.post(path('board/assign')).send({ items }).expect(403);
      await owner
        .post(path('board/assign'))
        .send({ items: [...items, ...items] })
        .expect(400);

      const other = await api.createCompany('stranger-assign');
      const stranger = await api.join(other.token);
      await stranger.post(path('board/assign')).send({ items }).expect(404);
      const own = path('board/assign', other.companyId);
      expect((await stranger.post(own).send({ items }).expect(200)).body).toEqual({
        assigned: 0,
        refused: [{ tripId: trip.id, problem: 'changed_meanwhile' }],
      });
      expect((await board()).unassigned).toHaveLength(1);
    });
  });

  it('cancels many trips, and leaves those that somebody has changed', async () => {
    const planned = await createTrip();
    const soon = await createTrip();
    await api.client.trip.update({
      where: { id: soon.id },
      data: { pickupAt: new Date(Date.now() + 60 * 60 * 1000) },
    });
    const gone = await createTrip();
    await step(gone.id, 'SCHEDULED', 'CANCELLED').expect(200);
    const items = [
      { tripId: planned.id, from: 'SCHEDULED' },
      { tripId: soon.id, from: 'SCHEDULED' },
      { tripId: gone.id, from: 'SCHEDULED' },
    ];
    const cancel = (body: object, by = owner, company = companyId) =>
      by.post(path('trips/cancel', company)).send(body);

    await (await employee(['trips:edit'])).post(path('trips/cancel')).send({ items }).expect(403);
    await cancel({ items: [] }).expect(400);
    await cancel({ items: [...items, ...items] }).expect(400);
    const other = await api.createCompany('stranger-cancel');
    const stranger = await api.join(other.token);
    await cancel({ items }, stranger).expect(404);
    expect((await cancel({ items }, stranger, other.companyId).expect(200)).body).toMatchObject({
      cancelled: 0,
    });

    expect((await cancel({ items, note: 'Clinic closed' }).expect(200)).body).toEqual({
      cancelled: 2,
      refused: [{ tripId: gone.id, problem: 'changed_meanwhile' }],
    });
    const last = async (id: string) =>
      openedTripSchema.parse((await owner.get(path(`trips/${id}`))).body).events.at(-1);
    const note = 'Clinic closed';
    expect(await last(planned.id)).toMatchObject({ toStatus: 'CANCELLED', note });
    expect(await last(soon.id)).toMatchObject({ toStatus: 'LATE_CANCEL', note });
    expect(await last(gone.id)).toMatchObject({ toStatus: 'CANCELLED', note: null });

    const again = await cancel({ items: [{ tripId: planned.id, from: 'CANCELLED' }] }).expect(200);
    expect(again.body).toEqual({
      cancelled: 0,
      refused: [{ tripId: planned.id, problem: 'step_not_allowed' }],
    });
  });

  it('keeps who did a finished trip when the run changes later', async () => {
    const driver = (firstName: string) =>
      add('drivers', { firstName, lastName: 'Lee', urgentButton: true, status: 'ACTIVE' });
    const driverId = await driver('Ann');
    const vehicleId = await createVehicle('1');
    const runId = await createRun('Morning', { driverId, vehicleId });
    const { id } = await createTrip();
    const done = async () =>
      openedTripSchema.parse((await owner.get(path(`trips/${id}`)).expect(200)).body).done;

    await assign(id, runId).expect(200);
    const steps = ['ASSIGNED', 'EN_ROUTE', 'ARRIVED', 'ON_BOARD', 'COMPLETED'] as const;
    for (const [index, from] of steps.slice(0, -1).entries()) {
      await step(id, from, steps[index + 1] ?? '').expect(200);
    }
    await owner
      .put(path(`runs/${runId}/crew`))
      .send({ driverId: await driver('Bob'), vehicleId, reason: 'Ann went home' })
      .expect(204);
    const result = await done();
    expect(result).toMatchObject({ driverName: 'Ann Lee', vehicleName: '1 P1' });
    expect(result.pickedUpAt).not.toBeNull();
    expect(result.droppedOffAt).not.toBeNull();
  });

  describe('a trip done outside the system', () => {
    const PAST = '2026-01-20';
    const outside = (change: object = {}, by = owner) =>
      by
        .post(path('trips/outside'))
        .send(tripInput({ serviceDate: PAST, dropoffTime: '10:30', ...change }));

    it('is saved as completed with its real times, driver and vehicle', async () => {
      const vehicleId = await createVehicle('1');
      const driverId = await add('drivers', {
        firstName: 'Ann',
        lastName: 'Lee',
        urgentButton: true,
        status: 'ACTIVE',
      });
      const trip = tripSchema.parse(
        (await outside({ driverId, vehicleId, unsignedReason: 'On paper' }).expect(201)).body,
      );
      expect(trip).toMatchObject({ status: 'COMPLETED', isOutside: true, runId: null });

      const opened = openedTripSchema.parse((await owner.get(path(`trips/${trip.id}`))).body);
      expect(opened.done).toEqual({
        driverId,
        vehicleId,
        noShowReasonId: null,
        pickupOdometer: null,
        dropoffOdometer: null,
        unsignedReason: 'On paper',
        noShowReason: null,
        driverName: 'Ann Lee',
        vehicleName: '1 P1',
        pickedUpAt: '2026-01-20T17:00:00.000Z',
        droppedOffAt: '2026-01-20T18:30:00.000Z',
      });
      expect(opened.events).toMatchObject([{ fromStatus: null, toStatus: 'COMPLETED' }]);
    });

    it.each([
      [{ dropoffTime: '' }, 'dropoffTime'],
      [{ dropoffTime: '09:00' }, 'dropoffTime'],
      [{ pickupTime: '' }, 'pickupTime'],
      [{ serviceDate: DAY }, 'serviceDate'],
      [{ driverId: crypto.randomUUID() }, ''],
    ])('refuses: %o', async (change, field) => {
      const response = await outside(change).expect(400);
      expect(response.body).toHaveProperty(['error', 'fields', field]);
    });

    it('refuses an authorization that does not cover it, and missing rights', async () => {
      const covered = { payerId: ids.payer, authorizationId: ids.authorization };
      expect(codeOf((await outside(covered).expect(409)).body)).toBe('authorization_not_valid');
      await outside({ payerId: ids.payer }).expect(201);
      await outside({}, await employee(['trips:edit'])).expect(403);
      expect(await api.client.trip.count({ where: { companyId } })).toBe(1);
    });
  });

  describe('correcting a finished trip', () => {
    const correct = (tripId: string, body: object, by = owner) =>
      by.post(path(`trips/${tripId}/correct`)).send({ reason: 'Wrong button', ...body });

    it('changes how it ended and keeps the old status in the history', async () => {
      const { id } = await createTrip();
      await step(id, 'SCHEDULED', 'CANCELLED').expect(200);
      await correct(id, { from: 'CANCELLED', to: 'COMPLETED', reason: ' ' }).expect(400);
      await correct(id, { from: 'CANCELLED', to: 'NO_SHOW' }).expect(400);
      await correct(id, { from: 'CANCELLED', to: 'COMPLETED' }).expect(200);
      expect(codeOf((await correct(id, { from: 'CANCELLED', to: 'COMPLETED' })).body)).toBe(
        'changed_meanwhile',
      );

      const opened = openedTripSchema.parse((await owner.get(path(`trips/${id}`))).body);
      expect(opened).toMatchObject({ canCorrect: true, trip: { status: 'COMPLETED' } });
      expect(opened.events.at(-1)).toMatchObject({
        fromStatus: 'CANCELLED',
        toStatus: 'COMPLETED',
        note: 'Wrong button',
      });
      const event = await api.client.auditEvent.findFirstOrThrow({
        where: { entityId: id, action: 'UPDATE' },
      });
      expect(event).toMatchObject({ reason: 'Wrong button', before: { status: 'CANCELLED' } });
    });

    it('is only for finished trips, for people with the right, and when the company allows it', async () => {
      const { id } = await createTrip();
      expect(codeOf((await correct(id, { from: 'SCHEDULED', to: 'COMPLETED' })).body)).toBe(
        'step_not_allowed',
      );
      await step(id, 'SCHEDULED', 'CANCELLED').expect(200);
      const body = { from: 'CANCELLED', to: 'COMPLETED' };
      const dispatcher = await employee(['dispatch:edit', 'trips:edit']);
      await correct(id, body, dispatcher).expect(403);
      const seen = await dispatcher.get(path(`trips/${id}`)).expect(200);
      expect(openedTripSchema.parse(seen.body).canCorrect).toBe(false);

      await api.client.companySettings.update({
        where: { companyId },
        data: { allowFinishedTripCorrection: false },
      });
      await correct(id, body).expect(403);
    });
  });

  describe('correcting the details of a finished trip', () => {
    const PAST = '2026-01-20';
    const open = async (id: string) =>
      openedTripSchema.parse((await owner.get(path(`trips/${id}`)).expect(200)).body);
    const driver = (firstName: string, status = 'ACTIVE') =>
      add('drivers', { firstName, lastName: 'Lee', urgentButton: true, status });
    const correct = (id: string, body: object, by = owner) =>
      by.post(path(`trips/${id}/correct-details`)).send({ reason: 'Wrong clock', ...body });

    /** A trip from 09:00 to 10:30 and everything the form sends back for it. */
    async function finished(change: object = {}) {
      const response = await owner
        .post(path('trips/outside'))
        .send(tripInput({ serviceDate: PAST, dropoffTime: '10:30', ...change }));
      expect(response.status, JSON.stringify(response.body)).toBe(201);
      const { id } = tripSchema.parse(response.body);
      const { input, version, done } = await open(id);
      const body = {
        ...input,
        version,
        driverId: done.driverId,
        vehicleId: done.vehicleId,
        pickedUpAt: `${PAST}T09:00`,
        droppedOffAt: `${PAST}T10:30`,
      };
      return { id, body };
    }

    it('changes times, crew and places, and keeps the old values in the history', async () => {
      const { id, body } = await finished({ driverId: await driver('Ann') });
      expect((await open(id)).trip.isCorrected).toBe(false);
      // The right driver may have left the company since then.
      const driverId = await driver('Bob', 'INACTIVE');
      const response = await correct(id, {
        ...body,
        driverId,
        pickedUpAt: `${PAST}T09:20`,
        dropoffAddress: '9 Elm St, Burbank',
        stops: [{ address: '3 Pine Rd' }],
        escorts: 1,
        notes: 'Call first',
      }).expect(200);
      expect(tripSchema.parse(response.body)).toMatchObject({
        isCorrected: true,
        status: 'COMPLETED',
        pickupAt: '2026-01-20T17:20:00.000Z',
        dropoffAddress: '9 Elm St, Burbank',
        stops: [{ address: '3 Pine Rd' }],
        escorts: 1,
      });

      const opened = await open(id);
      expect(opened.trip.isCorrected).toBe(true);
      expect(opened.done).toMatchObject({
        driverName: 'Bob Lee',
        pickedUpAt: '2026-01-20T17:20:00.000Z',
        droppedOffAt: '2026-01-20T18:30:00.000Z',
      });
      expect(opened.events.at(-1)).toMatchObject({
        fromStatus: 'COMPLETED',
        toStatus: 'COMPLETED',
        note: '09:00 – 10:30 → 09:20 – 10:30. Ann Lee, – → Bob Lee, –. Wrong clock',
      });
      const event = await api.client.auditEvent.findFirstOrThrow({
        where: { entityId: id, action: 'UPDATE' },
      });
      expect(event).toMatchObject({
        reason: 'Wrong clock',
        before: { pickedUpAt: `${PAST}T09:00`, dropoffAddress: '2 Oak Ave, Burbank' },
        after: { pickedUpAt: `${PAST}T09:20`, notes: '[protected]', driverId },
      });
      expect(JSON.stringify(event)).not.toContain('Call first');
    });

    it('keeps the plan, so a late trip stays late', async () => {
      const runId = await createRun('Morning', { driverId: await driver('Ann') });
      const { id } = await createTrip();
      await assign(id, runId).expect(200);
      const steps = ['ASSIGNED', 'EN_ROUTE', 'ARRIVED', 'ON_BOARD', 'COMPLETED'] as const;
      for (const [index, from] of steps.slice(0, -1).entries()) {
        await step(id, from, steps[index + 1] ?? '').expect(200);
      }
      // Done today for a trip of another day: times that stay the same are not checked again.
      const { trip, input, version, done } = await open(id);
      const row = await api.client.trip.findUniqueOrThrow({ where: { id } });
      const { timezone } = await api.client.companySettings.findUniqueOrThrow({
        where: { companyId },
      });
      const body = {
        ...input,
        version,
        driverId: done.driverId,
        pickedUpAt: toLocalText(row.pickedUpAt ?? expect.fail('no pickup'), timezone),
        droppedOffAt: toLocalText(row.droppedOffAt ?? expect.fail('no drop-off'), timezone),
        pickupTime: '05:00',
        escorts: 2,
      };
      await correct(id, body).expect(200);
      const after = await open(id);
      expect(after.trip).toMatchObject({
        escorts: 2,
        runId,
        pickupAt: trip.pickupAt,
        pickupUntil: trip.pickupUntil,
        appointmentAt: trip.appointmentAt,
      });
      expect(after.done).toEqual(done);
      expect(after.events.at(-1)?.note).toBe('Wrong clock');
      expect((await board()).runs[0]?.trips[0]?.isCorrected).toBe(true);
    });

    it.each([
      [{ reason: ' ' }, 'reason'],
      [{ pickupAddress: '' }, 'pickupAddress'],
      [{ pickedUpAt: '' }, 'pickedUpAt'],
      [{ pickedUpAt: '09:10' }, 'pickedUpAt'],
      [{ droppedOffAt: `${PAST}T08:00` }, 'droppedOffAt'],
      [{ droppedOffAt: '2026-02-20T10:30' }, 'droppedOffAt'],
      [{ vehicleId: crypto.randomUUID() }, ''],
    ])('refuses: %o', async (change, field) => {
      const { id, body } = await finished();
      const response = await correct(id, { ...body, ...change }).expect(400);
      expect(response.body).toHaveProperty(['error', 'fields', field]);
      expect((await open(id)).trip.isCorrected).toBe(false);
    });

    it('accepts a drop-off after midnight', async () => {
      const { id, body } = await finished();
      await correct(id, {
        ...body,
        pickedUpAt: `${PAST}T23:40`,
        droppedOffAt: '2026-01-21T00:15',
      }).expect(200);
      expect((await open(id)).events.at(-1)?.note).toBe(
        '09:00 – 10:30 → 23:40 – 2026-01-21 00:15. Wrong clock',
      );
    });

    it('ignores times and crew where nobody drove, and needs a reason for a no-show', async () => {
      const noShowReasonId = await add('noShowReasons', {
        code: 'GONE',
        label: 'Already gone',
        billable: false,
        sortOrder: 1,
        status: 'ACTIVE',
      });
      const { id } = await createTrip();
      await step(id, 'SCHEDULED', 'CANCELLED').expect(200);
      const again = async (change: object) => {
        const { input, version } = await open(id);
        const times = { pickedUpAt: `${PAST}T09:00`, droppedOffAt: `${PAST}T10:00` };
        return correct(id, { ...input, version, ...times, ...change });
      };
      const driverId = await driver('Ann');
      expect((await again({ driverId, escorts: 1 })).status).toBe(200);
      expect((await open(id)).done).toMatchObject({ driverId: null, pickedUpAt: null });

      await owner
        .post(path(`trips/${id}/correct`))
        .send({ from: 'CANCELLED', to: 'NO_SHOW', noShowReasonId, reason: 'x' })
        .expect(200);
      expect((await again({ driverId })).status).toBe(400);
      expect((await again({ driverId, noShowReasonId })).status).toBe(200);
      expect((await open(id)).done).toMatchObject({
        driverName: 'Ann Lee',
        pickedUpAt: null,
        noShowReason: 'Already gone',
      });
    });

    it('checks a new authorization', async () => {
      const { id, body } = await finished();
      const covered = { payerId: ids.payer, authorizationId: ids.authorization };
      expect(codeOf((await correct(id, { ...body, ...covered }).expect(409)).body)).toBe(
        'authorization_not_valid',
      );
      expect((await open(id)).input.authorizationId).toBeNull();
      await correct(id, { ...body, payerId: ids.payer }).expect(200);
    });

    it('is refused for older data, open trips, missing rights and other companies', async () => {
      const { id, body } = await finished();
      await correct(id, { ...body, escorts: 1 }).expect(200);
      expect(codeOf((await correct(id, { ...body, escorts: 2 }).expect(409)).body)).toBe(
        'changed_meanwhile',
      );
      const { version } = await open(id);
      await correct(id, { ...body, escorts: 1, version }).expect(200);
      // Saving the same values again leaves no trace in the history.
      expect((await open(id)).events).toHaveLength(2);

      const planned = await createTrip();
      const plan = await open(planned.id);
      const planBody = { ...plan.input, version: plan.version };
      expect(codeOf((await correct(planned.id, planBody).expect(409)).body)).toBe(
        'step_not_allowed',
      );

      const current = { ...body, version: (await open(id)).version, escorts: 3 };
      await correct(id, current, await employee(['dispatch:edit', 'trips:edit'])).expect(403);
      const other = await api.createCompany(`details-${companyNumber}`);
      const stranger = await api.join(other.token);
      await stranger
        .post(path(`trips/${id}/correct-details`, other.companyId))
        .send({ ...current, reason: 'x' })
        .expect(404);
      await api.client.companySettings.update({
        where: { companyId },
        data: { allowFinishedTripCorrection: false },
      });
      await correct(id, current).expect(403);
    });
  });

  describe('another driver or vehicle during the day', () => {
    const change = (runId: string, body: object, by = owner) =>
      by.put(path(`runs/${runId}/crew`)).send({ reason: 'Flat tire', ...body });

    it('changes the run and writes it into its unfinished trips', async () => {
      const [first, second] = [await createVehicle('1'), await createVehicle('2')];
      const runId = await createRun('Morning', { vehicleId: first });
      const done = await createTrip();
      const open = await createTrip();
      await assign(done.id, runId).expect(200);
      await assign(open.id, runId).expect(200);
      await step(done.id, 'ASSIGNED', 'CANCELLED').expect(200);

      await change(runId, { vehicleId: second, reason: '' }).expect(400);
      await change(runId, { vehicleId: second }).expect(204);
      expect((await board()).runs[0]).toMatchObject({ vehicleId: second, vehicleName: '2 P2' });

      const lastEvent = async (id: string) =>
        openedTripSchema.parse((await owner.get(path(`trips/${id}`))).body).events.at(-1);
      expect(await lastEvent(open.id)).toMatchObject({
        fromStatus: 'ASSIGNED',
        toStatus: 'ASSIGNED',
        note: '–, 1 P1 → –, 2 P2. Flat tire',
      });
      expect((await lastEvent(done.id))?.toStatus).toBe('CANCELLED');
      // Saving the same choice again changes nothing.
      const count = () => api.client.tripEvent.count({ where: { tripId: open.id } });
      const before = await count();
      await change(runId, { vehicleId: second }).expect(204);
      expect(await count()).toBe(before);
    });

    it('refuses a vehicle that is not active, a closed run and a stranger', async () => {
      const broken = await createVehicle('1', { status: 'OUT_OF_SERVICE' });
      const runId = await createRun('Morning');
      const closed = await createRun('Old', { status: 'FINISHED' });
      expect(codeOf((await change(runId, { vehicleId: broken }).expect(409)).body)).toBe(
        'vehicle_not_active',
      );
      expect((await board()).runs[0]?.vehicleId).toBeNull();
      const vehicleId = await createVehicle('2');
      expect(codeOf((await change(closed, { vehicleId }).expect(409)).body)).toBe('run_closed');
      await change(runId, { vehicleId }, await employee(['dispatch:view'])).expect(403);
      const other = await api.createCompany(`crew-${companyNumber}`);
      const stranger = await api.join(other.token);
      await stranger
        .put(path(`runs/${runId}/crew`, other.companyId))
        .send({ reason: 'x' })
        .expect(404);
    });
  });

  it('counts the trips of today in the overview', async () => {
    await api.client.companySettings.update({
      where: { companyId },
      data: { timezone: 'America/Los_Angeles' },
    });
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' }).format();
    await createTrip({ serviceDate: today });
    await createTrip({ serviceDate: today, willCall: true });
    const cancelled = await createTrip({ serviceDate: today });
    await step(cancelled.id, 'SCHEDULED', 'CANCELLED').expect(200);
    await createTrip();
    await createTrip({ serviceDate: today });
    const vehicleId = await createVehicle('1');
    await createRun('Without a vehicle', { serviceDate: today });
    await createRun('Morning', { serviceDate: today, vehicleId });
    await createRun('Evening', { serviceDate: today, vehicleId });
    await createRun('Tomorrow', { vehicleId: await createVehicle('2') });
    const all = async (by: Browser) =>
      overviewSchema.parse((await by.get(path('overview')).expect(200)).body);
    const overview = async (by: Browser) => (await all(by)).today;
    // Two trips of one member count once.
    expect(await all(owner)).toMatchObject({
      membersToday: 1,
      vehiclesToday: 1,
      driversOnShift: 0,
    });
    expect(await overview(owner)).toEqual({
      trips: 3,
      unassigned: 2,
      willCalls: 1,
      inProgress: 0,
      completed: 0,
    });
    expect(await overview(await employee(['vehicles:view']))).toBeUndefined();
  });

  it('filters trips by day, status and name', async () => {
    await createTrip();
    await createTrip({ serviceDate: NEXT_DAY });
    const total = async (query: string) =>
      tripPageSchema.parse((await owner.get(path(`trips?${query}`)).expect(200)).body).total;
    expect(await total('')).toBe(2);
    expect(await total(`from=${NEXT_DAY}`)).toBe(1);
    expect(await total(`to=${DAY}&search=stone%20glendale`)).toBe(1);
    expect(await total('status=COMPLETED')).toBe(0);
    expect(await total('search=2')).toBe(2);
  });

  it('keeps companies apart and checks rights', async () => {
    const { id } = await createTrip();
    const runId = await createRun('Morning');
    const scheduler = await employee(['trips:edit']);
    await scheduler.get(path(`trips/${id}`)).expect(200);
    await assign(id, runId, scheduler).expect(403);
    await scheduler.get(path(`board?date=${DAY}`)).expect(403);

    const other = await api.createCompany(`foreign-${companyNumber}`);
    const stranger = await api.join(other.token);
    await stranger.get(path(`trips/${id}`, other.companyId)).expect(404);
    await stranger
      .put(path(`trips/${id}/run`, other.companyId))
      .send({ runId })
      .expect(404);
    await stranger.post(path('trips', other.companyId)).send(tripInput()).expect(400);
    await stranger.get(path(`trips/${id}`)).expect(404);
  });

  it('gives every trip its own number at the same time', async () => {
    const responses = await Promise.all(
      Array.from({ length: 6 }, () => owner.post(path('trips')).send(tripInput())),
    );
    const numbers = responses.map(({ body }) => z.array(tripSchema).parse(body)[0]?.number);
    expect(numbers.sort()).toEqual([1, 2, 3, 4, 5, 6]);
  });
});
