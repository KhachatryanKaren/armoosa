import {
  auditPageSchema,
  boardSchema,
  changedRunsSchema,
  companySettingsSchema,
  createdInvitationSchema,
  createdPlannedSchema,
  openedTripSchema,
  recordPageSchema,
  recordSchema,
  runDifferencesSchema,
  runGroupsSchema,
  tripPageSchema,
  tripSchema,
  updatedRunsSchema,
  type RecordKind,
  type RunDifference,
  type Trip,
} from '@armoosa/contracts';
import { scheduledDays, WEEKDAYS, type Permission } from '@armoosa/domain';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { startTestApi, type Browser, type TestApi } from '../testing.js';

const DAY_MS = 86_400_000;
/** Companies in the tests work in this timezone. */
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' }).format();
const inDays = (days: number) =>
  new Date(Date.parse(today) + days * DAY_MS).toISOString().slice(0, 10);

describe('repeating plans', () => {
  let api: TestApi;
  let owner: Browser;
  let companyId: string;
  let companyNumber = 0;
  let memberId: string;
  let levelOfServiceId: string;

  const path = (rest: string, company = companyId) => `/api/v1/companies/${company}/${rest}`;

  async function add(kind: RecordKind, fields: object): Promise<string> {
    const response = await owner.post(path(`records/${kind}`)).send(fields);
    expect(response.status, `${kind}: ${JSON.stringify(response.body)}`).toBe(201);
    return recordSchema.parse(response.body).id;
  }

  const order = (change: object = {}) => ({
    memberId,
    weekdays: [...WEEKDAYS],
    validFrom: inDays(1),
    pickupTime: '09:00',
    appointmentTime: '10:00',
    returnTrip: 'WILL_CALL',
    pickupLabel: 'Home',
    pickupAddress: '1 Main St, Glendale',
    dropoffLabel: 'Clinic',
    dropoffAddress: '2 Oak Ave, Burbank',
    levelOfServiceId,
    escorts: 0,
    careAttendants: 0,
    notes: 'Gate code 1234',
    status: 'ACTIVE',
    ...change,
  });
  const schedule = (name: string, change: object = {}) => ({
    name,
    creation: 'AUTOMATIC',
    weekdays: [...WEEKDAYS],
    startTime: '06:00',
    endTime: '14:00',
    validFrom: inDays(1),
    attendants: 0,
    status: 'ACTIVE',
    ...change,
  });

  const create = async (what: 'trips' | 'runs', until: string) =>
    createdPlannedSchema.parse(
      (
        await owner
          .post(path(`schedules/${what}`))
          .send({ until })
          .expect(200)
      ).body,
    );
  const trips = async (): Promise<Trip[]> =>
    tripPageSchema.parse((await owner.get(path('trips')).expect(200)).body).items;
  const runs = async () =>
    recordPageSchema.parse((await owner.get(path('records/runs')).expect(200)).body).items;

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
    const company = await api.createCompany(`plans-${companyNumber}`);
    companyId = company.companyId;
    await api.client.companySettings.update({
      where: { companyId },
      data: { timezone: 'America/Los_Angeles' },
    });
    owner = await api.join(company.token);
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
      sex: 'FEMALE',
      requiresAttendant: false,
      escorts: 0,
      careAttendants: 0,
      status: 'ACTIVE',
    });
  });

  describe('standing orders', () => {
    it('creates a trip with its way back on every chosen day', async () => {
      const weekdays = ['MON', 'WED', 'FRI'];
      const orderId = await add('standingOrders', order({ weekdays }));
      const days = scheduledDays(
        { weekdays, validFrom: inDays(1), validTo: null },
        today,
        inDays(14),
      );
      expect(await create('trips', inDays(14))).toEqual({ created: days.length * 2, skipped: [] });

      const all = await trips();
      expect(new Set(all.map(({ serviceDate }) => serviceDate))).toEqual(new Set(days));
      expect(all.map(({ number }) => number).sort((a, b) => a - b)).toEqual(
        Array.from({ length: days.length * 2 }, (_, index) => index + 1),
      );
      expect(all.every(({ standingOrderId }) => standingOrderId === orderId)).toBe(true);
      const [there, back] = all;
      expect(there).toMatchObject({ status: 'SCHEDULED', dropoffLabel: 'Clinic' });
      expect(back).toMatchObject({ status: 'WILL_CALL', pickupAt: null, pickupLabel: 'Clinic' });

      // The notes are encrypted again for the trip, so they can be read there.
      const opened = await owner.get(path(`trips/${there?.id}`)).expect(200);
      expect(opened.body).toHaveProperty(['input', 'notes'], 'Gate code 1234');
      expect(opened.body).toHaveProperty(['input', 'pickupTime'], '09:00');
      const rows = await api.client.standingOrder.findMany({ where: { companyId } });
      expect(rows[0]?.notes).toMatch(/^v1\./);
    });

    it('never creates a day twice, also after a trip was moved or cancelled', async () => {
      await add('standingOrders', order({ returnTrip: 'NONE' }));
      expect((await create('trips', inDays(2))).created).toBe(2);
      const [first] = await trips();
      await owner
        .post(path(`trips/${first?.id}/step`))
        .send({ from: 'SCHEDULED', to: 'CANCELLED' })
        .expect(200);
      expect((await create('trips', inDays(2))).created).toBe(0);
      expect((await create('trips', inDays(3))).created).toBe(1);
    });

    it('cancels the planned trips of a period together', async () => {
      const orderId = await add('standingOrders', order());
      await add('standingOrders', order({ pickupTime: '08:00', returnTrip: 'NONE' }));
      await create('trips', inDays(4));
      const cancel = (body: object, by = owner) =>
        by.post(path(`schedules/orders/${orderId}/cancel`)).send(body);

      await cancel({ from: inDays(3), until: inDays(2) }).expect(400);
      await cancel({ from: today }, await employee(['schedules:view'])).expect(403);
      const body = { from: inDays(2), until: inDays(3), note: 'In hospital' };
      expect((await cancel(body).expect(200)).body).toEqual({ cancelled: 4 });
      expect((await cancel(body).expect(200)).body).toEqual({ cancelled: 0 });

      const cancelled = (await trips()).filter(({ status }) => status === 'CANCELLED');
      expect(cancelled).toHaveLength(4);
      expect(cancelled.every((trip) => trip.standingOrderId === orderId)).toBe(true);
      const opened = await owner.get(path(`trips/${cancelled[0]?.id}`)).expect(200);
      expect(openedTripSchema.parse(opened.body).events.at(-1)?.note).toBe('In hospital');
      expect((await create('trips', inDays(4))).created).toBe(0);
    });

    it('creates every day once when several people ask at the same moment', async () => {
      await add('standingOrders', order({ returnTrip: 'NONE' }));
      const results = await Promise.all([1, 2, 3].map(() => create('trips', inDays(5))));
      expect(results.reduce((sum, { created }) => sum + created, 0)).toBe(5);
      expect(await trips()).toHaveLength(5);
    });

    it('leaves out inactive orders, inactive members and days outside the dates', async () => {
      await add('standingOrders', order({ status: 'INACTIVE' }));
      await add(
        'standingOrders',
        order({ validFrom: inDays(2), validTo: inDays(3), returnTrip: 'NONE' }),
      );
      const left = await add('members', {
        firstName: 'Old',
        lastName: 'Friend',
        sex: 'MALE',
        requiresAttendant: false,
        escorts: 0,
        careAttendants: 0,
        status: 'INACTIVE',
      });
      await add('standingOrders', order({ memberId: left }));
      expect(await create('trips', inDays(10))).toEqual({
        created: 2,
        skipped: [{ name: 'Old Friend', day: null, reason: 'member_not_active' }],
      });
    });

    it('does not create a trip for a time that is already over', async () => {
      await add(
        'standingOrders',
        order({ validFrom: today, validTo: today, pickupTime: '00:00', appointmentTime: '' }),
      );
      expect((await create('trips', today)).created).toBe(0);
    });

    it.each([
      [{ weekdays: [] }, 'weekdays', 'no_weekday'],
      [{ validTo: '2020-01-01' }, 'validTo', 'end_before_start'],
      [{ returnTrip: 'TIMED' }, 'returnTime', 'invalid_type'],
      [{ returnTrip: 'TIMED', returnTime: '09:30' }, 'returnTime', 'return_before_appointment'],
      [{ appointmentTime: '08:00' }, 'appointmentTime', 'appointment_before_pickup'],
    ])('refuses a wrong order: %o', async (change, field, code) => {
      const response = await owner
        .post(path('records/standingOrders'))
        .send(order(change))
        .expect(400);
      expect(response.body).toHaveProperty(['error', 'fields', field], code);
    });
  });

  describe('run schedules', () => {
    it('creates runs with their unit and shows it on the board', async () => {
      const unitId = await add('units', { number: '12', status: 'ACTIVE' });
      await add('runSchedules', schedule('Morning', { unitId }));
      expect(await create('runs', inDays(3))).toEqual({ created: 3, skipped: [] });
      const board = await owner.get(path(`board?date=${inDays(1)}`)).expect(200);
      expect(boardSchema.parse(board.body).runs).toMatchObject([
        { name: 'Morning', unitNumber: '12', status: 'PLANNED' },
      ]);
    });

    it('does not create a deleted run again', async () => {
      await add('runSchedules', schedule('Morning'));
      await create('runs', inDays(2));
      const [run] = await runs();
      await owner.delete(path(`records/runs/${run?.id}`)).expect(204);
      expect((await create('runs', inDays(2))).created).toBe(0);
      expect(await runs()).toHaveLength(1);
    });

    it('tells which days already have a run with this name', async () => {
      await add('runs', {
        name: 'Morning',
        serviceDate: inDays(1),
        startTime: '05:00',
        endTime: '10:00',
        attendants: 0,
        status: 'PLANNED',
      });
      await add('runSchedules', schedule('Morning'));
      expect(await create('runs', inDays(2))).toEqual({
        created: 1,
        skipped: [{ name: 'Morning', day: inDays(1), reason: 'name_taken' }],
      });
    });

    it('keeps tonight for a night run', async () => {
      await add(
        'runSchedules',
        schedule('Night', { validFrom: today, startTime: '22:00', endTime: '06:00' }),
      );
      expect((await create('runs', today)).created).toBe(1);
    });

    it('creates the runs of the next two weeks every night, and each day only once', async () => {
      await add('runSchedules', schedule('Morning'));
      await add('runSchedules', schedule('Old', { status: 'INACTIVE' }));
      await Promise.all([api.createAutomaticRuns(), api.createAutomaticRuns()]);
      const created = await runs();
      expect(created.map(({ name }) => name)).toEqual(Array(14).fill('Morning'));

      await owner.delete(path(`records/runs/${created[0]?.id}`)).expect(204);
      await api.createAutomaticRuns();
      expect(await runs()).toHaveLength(13);

      await api.openHistory(owner, companyId);
      const history = await owner.get(path('audit?entityType=created_runs')).expect(200);
      expect(auditPageSchema.parse(history.body).items).toMatchObject([
        { actorName: 'Armoosa', after: { count: 14, until: inDays(14) } },
      ]);
    });

    it('gives its breaks, group and garage to the runs, and asks about later changes', async () => {
      const vehicleGroupId = await add('vehicleGroups', { name: 'Lift vans', color: '#1d4ed8' });
      const garageId = await add('garages', { name: 'Main', type: 'GARAGE' });
      const more = { breaks: ['10:00-10:30', '08:00-08:15'], vehicleGroupId, garageId };
      const id = await add('runSchedules', schedule('Morning', more));
      await create('runs', inDays(1));
      const breaks = ['08:00-08:15', '10:00-10:30'];
      expect(await runs()).toMatchObject([{ breaks, vehicleGroupId, garageId }]);
      const board = boardSchema.parse(
        (await owner.get(path(`board?date=${inDays(1)}`)).expect(200)).body,
      );
      expect(board.runs).toMatchObject([{ breaks }]);

      const save = (fields: object) =>
        owner.put(path(`records/runSchedules/${id}`)).send(schedule('Morning', fields));
      const differences = async () =>
        runDifferencesSchema.parse(
          (await owner.get(path(`schedules/runs/${id}/differences`)).expect(200)).body,
        );
      expect(await differences()).toEqual([]);
      await save({ ...more, breaks: ['11:00-11:30'], garageId: null }).expect(200);
      const [difference] = await differences();
      expect(difference?.changes).toEqual([
        { field: 'breaks', before: '08:00-08:15, 10:00-10:30', after: '11:00-11:30' },
        { field: 'garageId', before: 'Main', after: null },
      ]);
      await owner
        .post(path(`schedules/runs/${id}/update`))
        .send({ runIds: [difference?.runId] })
        .expect(200);
      expect(await runs()).toMatchObject([
        { breaks: ['11:00-11:30'], vehicleGroupId, garageId: null },
      ]);

      for (const [wrong, code] of [
        [['13:45-14:15'], 'break_outside_hours'],
        [['10:00-'], 'break_incomplete'],
        [['10:00-10:30', '10:15-10:45'], 'breaks_overlap'],
      ] as const) {
        const response = await save({ breaks: wrong }).expect(400);
        expect(response.body).toHaveProperty(['error', 'fields', 'breaks'], code);
      }
      const other = await api.createCompany(`garage-foreign-${companyNumber}`);
      const stranger = await api.join(other.token);
      await stranger
        .post(path('records/runSchedules', other.companyId))
        .send(schedule('Morning', { garageId }))
        .expect(400);
    });

    it('leaves the manual schedules for the button', async () => {
      const id = await add('runSchedules', schedule('Morning', { creation: 'MANUAL' }));
      await api.createAutomaticRuns();
      expect(await runs()).toHaveLength(0);

      expect(await create('runs', inDays(2))).toEqual({ created: 2, skipped: [] });
      // The days that the button has created are not created again.
      await owner
        .put(path(`records/runSchedules/${id}`))
        .send(schedule('Morning'))
        .expect(200);
      await api.createAutomaticRuns();
      expect(await runs()).toHaveLength(14);

      await owner
        .post(path('records/runSchedules'))
        .send(schedule('Evening', { creation: 'SOMETIMES' }))
        .expect(400);
    });

    it('follows the days in the settings, and zero turns it off', async () => {
      await add('runSchedules', schedule('Morning'));
      const response = await owner.get(path('settings')).expect(200);
      const settings = companySettingsSchema.parse(response.body);
      const save = (runDaysAhead: number) =>
        owner.put(path('settings')).send({ ...settings, runDaysAhead });

      await save(0).expect(200);
      await api.createAutomaticRuns();
      expect(await runs()).toHaveLength(0);

      await save(3).expect(200);
      await api.createAutomaticRuns();
      expect(await runs()).toHaveLength(3);

      await save(32).expect(400);
    });
  });

  describe('created runs of a changed schedule', () => {
    let scheduleId: string;

    const differences = async (): Promise<RunDifference[]> =>
      runDifferencesSchema.parse(
        (await owner.get(path(`schedules/runs/${scheduleId}/differences`)).expect(200)).body,
      );
    const update = (runIds: string[], by = owner) =>
      by.post(path(`schedules/runs/${scheduleId}/update`)).send({ runIds });
    const change = (fields: object) =>
      owner
        .put(path(`records/runSchedules/${scheduleId}`))
        .send(schedule('Morning', fields))
        .expect(200);
    const runsByDay = async () => {
      const day = (run: object) => ('serviceDate' in run ? z.string().parse(run.serviceDate) : '');
      return [...(await runs())].sort((a, b) => day(a).localeCompare(day(b)));
    };
    const driver = (firstName: string, status = 'ACTIVE') =>
      add('drivers', { firstName, lastName: 'Driver', urgentButton: true, status });

    /** A trip of the first day on its run. */
    async function addTrip(): Promise<string> {
      const [run] = await runsByDay();
      const response = await owner.post(path('trips')).send({
        memberId,
        serviceDate: inDays(1),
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
      const [trip] = z.array(tripSchema).parse(response.body);
      await owner
        .put(path(`trips/${trip?.id}/run`))
        .send({ runId: run?.id })
        .expect(200);
      return trip?.id ?? '';
    }

    beforeEach(async () => {
      scheduleId = await add('runSchedules', schedule('Morning'));
      await create('runs', inDays(3));
    });

    it('are listed with what is different, and are updated together', async () => {
      expect(await differences()).toEqual([]);
      const driverId = await driver('Dan');
      const tripId = await addTrip();
      await change({ startTime: '07:00', driverId });

      const list = await differences();
      expect(list).toHaveLength(3);
      expect(list[0]).toMatchObject({
        day: inDays(1),
        action: 'update',
        changes: [
          { field: 'startTime', before: '06:00', after: '07:00' },
          { field: 'driverId', before: null, after: 'Dan Driver' },
        ],
        trips: 1,
        changedByHand: false,
        blocked: null,
      });

      const chosen = list.slice(0, 2).map(({ runId }) => runId);
      const answer = await update(chosen).expect(200);
      expect(updatedRunsSchema.parse(answer.body)).toEqual({ updated: 2, cancelled: 0 });
      expect((await runsByDay()).map((run) => [run.startTime, run.driverId])).toEqual([
        ['07:00', driverId],
        ['07:00', driverId],
        ['06:00', null],
      ]);
      expect(await differences()).toHaveLength(1);

      const opened = openedTripSchema.parse((await owner.get(path(`trips/${tripId}`))).body);
      expect(opened.events.at(-1)?.note).toBe('–, – → Dan Driver, –');
      await api.openHistory(owner, companyId);
      const history = auditPageSchema.parse(
        (await owner.get(path('audit?entityType=scheduled_run')).expect(200)).body,
      );
      expect(history.items).toHaveLength(2);
      expect(history.items[0]).toMatchObject({
        before: { startTime: '06:00', driverId: null },
        after: { startTime: '07:00', driverId },
      });
    });

    it('are marked when a person changed the same value for that day', async () => {
      const [first, second] = await runsByDay();
      const [ann, dan] = [await driver('Ann'), await driver('Dan')];
      const { id, ...fields } = first ?? { id: '' };
      await owner
        .put(path(`records/runs/${id}`))
        .send({ ...fields, driverId: ann })
        .expect(200);
      const { id: secondId, ...secondFields } = second ?? { id: '' };
      await owner
        .put(path(`records/runs/${secondId}`))
        .send({ ...secondFields, notes: 'Bring water' })
        .expect(200);

      await change({ driverId: dan, notes: 'Bring water' });
      expect((await differences()).map(({ changedByHand }) => changedByHand)).toEqual([
        true,
        false,
        false,
      ]);

      // After it follows the schedule again, the older change does not count.
      await update([id]).expect(200);
      await change({ driverId: ann, notes: 'Bring water' });
      expect((await differences())[0]).toMatchObject({ runId: id, changedByHand: false });
    });

    it('are cancelled when their day is no longer planned, but not with trips', async () => {
      await addTrip();
      await change({ validFrom: inDays(3) });
      const list = await differences();
      expect(list).toMatchObject([
        { day: inDays(1), action: 'cancel', changes: [], trips: 1, blocked: 'has_trips' },
        { day: inDays(2), action: 'cancel', changes: [], trips: 0, blocked: null },
      ]);
      const [blocked, free] = list.map(({ runId }) => runId) as [string, string];
      const refused = await update([blocked, free]).expect(409);
      expect(refused.body).toHaveProperty(['error', 'code'], 'runs_changed');
      const answer = await update([free]).expect(200);
      expect(answer.body).toEqual({ updated: 0, cancelled: 1 });
      expect((await runsByDay()).map(({ status }) => status)).toEqual([
        'PLANNED',
        'CANCELLED',
        'PLANNED',
      ]);
      // Nothing is created again on the cancelled day.
      await change({});
      expect((await create('runs', inDays(3))).created).toBe(0);
    });

    it('stay as they are when work has started or the name is used', async () => {
      const tripId = await addTrip();
      await owner
        .post(path(`trips/${tripId}/step`))
        .send({ from: 'ASSIGNED', to: 'EN_ROUTE' })
        .expect(200);
      await add('runs', {
        name: 'Early',
        serviceDate: inDays(2),
        startTime: '05:00',
        endTime: '10:00',
        attendants: 0,
        status: 'PLANNED',
      });
      await owner
        .put(path(`records/runSchedules/${scheduleId}`))
        .send(schedule('Early'))
        .expect(200);
      expect((await differences()).map(({ blocked }) => blocked)).toEqual([
        'started',
        'name_taken',
        null,
      ]);
    });

    it('do not get a driver who is not active, and need the right and the company', async () => {
      await change({ driverId: await driver('Old', 'INACTIVE') });
      const [first] = await differences();
      const runIds = [first?.runId ?? ''];
      const refused = await update(runIds).expect(409);
      expect(refused.body).toHaveProperty(['error', 'code'], 'driver_not_active');

      await update([]).expect(400);
      await update([crypto.randomUUID()]).expect(409);
      await update(runIds, await employee(['schedules:view', 'runs:edit'])).expect(403);
      const other = await api.createCompany(`plans-foreign-${companyNumber}`);
      const stranger = await api.join(other.token);
      await stranger
        .post(path(`schedules/runs/${scheduleId}/update`, other.companyId))
        .send({ runIds })
        .expect(404);
      await stranger
        .get(path(`schedules/runs/${scheduleId}/differences`, other.companyId))
        .expect(404);
    });
  });

  it.each([
    [-1, 'past_date'],
    [32, 'too_far_ahead'],
  ])('refuses to plan until day %i', async (days, code) => {
    for (const what of ['trips', 'runs']) {
      const response = await owner
        .post(path(`schedules/${what}`))
        .send({ until: inDays(days) })
        .expect(400);
      expect(response.body).toHaveProperty(['error', 'fields', 'until'], code);
    }
  });

  it('keeps companies apart, checks rights and writes the history', async () => {
    await add('standingOrders', order({ returnTrip: 'NONE' }));
    const body = { until: inDays(2) };
    const viewer = await employee(['schedules:view']);
    await viewer.get(path('records/standingOrders')).expect(200);
    await viewer.post(path('schedules/trips')).send(body).expect(403);

    const other = await api.createCompany(`plans-other-${companyNumber}`);
    const stranger = await api.join(other.token);
    await stranger.post(path('schedules/trips')).send(body).expect(404);
    const own = await stranger
      .post(path('schedules/trips', other.companyId))
      .send(body)
      .expect(200);
    expect(own.body).toEqual({ created: 0, skipped: [] });

    await create('trips', inDays(2));
    await api.openHistory(owner, companyId);
    const history = auditPageSchema.parse(
      (await owner.get(path('audit?action=CREATE')).expect(200)).body,
    );
    expect(history.items[0]).toMatchObject({
      action: 'CREATE',
      entityType: 'created_trips',
      after: { count: 2, until: inDays(2) },
    });
    expect(JSON.stringify(history)).not.toContain('Gate code');
  });

  describe('the list of runs', () => {
    const groups = async (query = '') =>
      runGroupsSchema.parse((await owner.get(path(`runs/groups${query}`)).expect(200)).body);
    const single = (name: string, change: object = {}) =>
      add('runs', {
        name,
        serviceDate: inDays(2),
        startTime: '06:00',
        endTime: '14:00',
        attendants: 0,
        status: 'PLANNED',
        ...change,
      });
    const change = (body: object, by = owner) => by.post(path('runs/many')).send(body);
    const addDriver = (firstName: string, status = 'ACTIVE') =>
      add('drivers', { firstName, lastName: 'Webb', urgentButton: false, status });

    it('shows the runs of a schedule as one row, and the others alone', async () => {
      const driverId = await addDriver('Marcus');
      const id = await add('runSchedules', schedule('Morning', { driverId }));
      await create('runs', inDays(4));
      await single('Extra');
      const [group, ...others] = await groups('?period=UPCOMING');
      expect(others).toEqual([]);
      expect(group).toMatchObject({
        id,
        name: 'Morning',
        driverName: 'Marcus Webb',
        runs: 4,
        firstDay: inDays(1),
        lastDay: inDays(4),
        differs: [],
      });
      const elena = await addDriver('Elena');
      const changed = (runIds: string[] = []) =>
        change({ action: 'assign', runIds, driverId: elena });
      await changed(group?.plannedIds.slice(1)).expect(200);
      expect((await groups())[0]).toMatchObject({ runs: 4, differs: ['driverId'] });
      await changed(group?.plannedIds).expect(200);
      expect((await groups())[0]).toMatchObject({ driverName: 'Elena Webb', differs: [] });
      expect(group?.plannedIds).toHaveLength(4);

      const names = async (scheduleId: string) =>
        recordPageSchema
          .parse((await owner.get(path(`records/runs?runScheduleId=${scheduleId}`))).body)
          .items.map(({ name }) => name);
      expect(await names('NONE')).toEqual(['Extra']);
      expect(await names(id)).toEqual(['Morning', 'Morning', 'Morning', 'Morning']);
      expect(await groups('?search=elena')).toHaveLength(1);
      expect(await groups('?search=extra')).toEqual([]);
      expect(await groups('?status=FINISHED')).toEqual([]);
    });

    it('gives many planned runs another driver, and leaves the started ones', async () => {
      const driverId = await addDriver('Elena');
      const one = await single('One');
      const two = await single('Two');
      const started = await single('Started', { status: 'ACTIVE' });
      const runIds = [one, two, started, one];
      const result = await change({ action: 'assign', runIds, driverId }).expect(200);
      expect(changedRunsSchema.parse(result.body)).toEqual({
        changed: 2,
        closed: 1,
        withTrips: 0,
      });
      const saved = await runs();
      expect(saved.find(({ id }) => id === one)?.driverId).toBe(driverId);
      expect(saved.find(({ id }) => id === started)?.driverId).toBeNull();

      await change({ action: 'assign', runIds }).expect(400);
      await change({ action: 'assign', runIds, vehicleId: one }).expect(400);
      const away = await addDriver('Victor', 'INACTIVE');
      await change({ action: 'assign', runIds, driverId: away }).expect(409);
      await change({ action: 'assign', runIds: [one], driverId: null }).expect(200);
      expect((await runs()).find(({ id }) => id === one)?.driverId).toBeNull();
    });

    it('cancels many runs, but none with trips', async () => {
      const empty = await single('Empty');
      const full = await single('Full');
      await add('standingOrders', order({ validFrom: inDays(2) }));
      await create('trips', inDays(2));
      const trip = (await trips()).find(({ status }) => status === 'SCHEDULED');
      await owner
        .put(path(`trips/${trip?.id}/run`))
        .send({ runId: full })
        .expect(200);
      const result = await change({ action: 'cancel', runIds: [empty, full] }).expect(200);
      expect(changedRunsSchema.parse(result.body)).toEqual({
        changed: 1,
        closed: 0,
        withTrips: 1,
      });
      const status = async (id: string) => (await runs()).find((run) => run.id === id)?.status;
      expect([await status(empty), await status(full)]).toEqual(['CANCELLED', 'PLANNED']);
    });

    it('needs the rights for runs, and never touches another company', async () => {
      const id = await single('Ours');
      const viewer = await employee(['runs:view']);
      await viewer.get(path('runs/groups')).expect(200);
      await change({ action: 'cancel', runIds: [id] }, viewer).expect(403);
      await (await employee(['vehicles:view'])).get(path('runs/groups')).expect(403);
      const other = await api.createCompany(`plans-other-${companyNumber}`);
      const stranger = await api.join(other.token);
      const result = await stranger
        .post(path('runs/many', other.companyId))
        .send({ action: 'cancel', runIds: [id] })
        .expect(200);
      expect(result.body).toMatchObject({ changed: 0, closed: 1 });
      expect((await runs())[0]?.status).toBe('PLANNED');
    });
  });
});
