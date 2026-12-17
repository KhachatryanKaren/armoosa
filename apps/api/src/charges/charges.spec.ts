import {
  chargePageSchema,
  createdInvitationSchema,
  openedChargeSchema,
  readyChargesSchema,
  openedTripSchema,
  recordSchema,
  tripSchema,
  type RecordKind,
} from '@armoosa/contracts';
import { calculateCharge, type Permission } from '@armoosa/domain';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { EXACT_RATES, NO_CLAIMS, startTestApi, type Browser, type TestApi } from '../testing.js';

const DAY = '2026-01-20';

const RATE = {
  name: 'Standard',
  baseFare: '50.00',
  perLoadedMile: '3.26',
  perDeadheadMile: '1.00',
  minimumFare: '0',
  freeWaitMinutes: 0,
  perWaitMinute: '0.50',
  noShowFee: '25.00',
  lateCancelFee: '15.00',
  escortFee: '10.00',
  ...EXACT_RATES,
  baseCode: 'A0130',
  status: 'ACTIVE',
};

describe('charges', () => {
  let api: TestApi;
  let owner: Browser;
  let companyId: string;
  let companyNumber = 0;
  let ids: Record<'member' | 'level' | 'rate' | 'payer' | 'reason', string>;

  const path = (rest: string, company = companyId) => `/api/v1/companies/${company}/${rest}`;

  async function add(kind: RecordKind, fields: object): Promise<string> {
    const response = await owner.post(path(`records/${kind}`)).send(fields);
    expect(response.status, `${kind}: ${JSON.stringify(response.body)}`).toBe(201);
    return recordSchema.parse(response.body).id;
  }

  const payer = (name: string, change: object = {}) =>
    add('payers', {
      name,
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
      ...change,
    });

  /** A completed trip of the past. */
  async function finished(change: object = {}): Promise<string> {
    const response = await owner.post(path('trips/outside')).send({
      memberId: ids.member,
      serviceDate: DAY,
      pickupTime: '09:00',
      dropoffTime: '10:30',
      pickupAddress: '1 Main St, Glendale',
      dropoffAddress: '2 Oak Ave, Burbank',
      stops: [],
      levelOfServiceId: ids.level,
      payerId: ids.payer,
      escorts: 1,
      careAttendants: 0,
      ...change,
    });
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    return tripSchema.parse(response.body).id;
  }

  const open = async (tripId: string) =>
    openedChargeSchema.parse((await owner.get(path(`charges/${tripId}`)).expect(200)).body);

  const INPUT = { loadedMiles: '6.21', deadheadMiles: '0', waitMinutes: 15, useNewRates: false };
  const put = (tripId: string, body: object, by = owner) =>
    by.put(path(`charges/${tripId}`)).send({ ...INPUT, ...body });
  const save = async (tripId: string, expectedTotal: string, change: object = {}) =>
    put(tripId, { expectedTotal, ...change }).expect(204);

  const codeOf = (body: unknown) =>
    z.object({ error: z.object({ code: z.string() }) }).parse(body).error.code;
  const list = async (query = '') =>
    chargePageSchema.parse((await owner.get(path(`charges?${query}`)).expect(200)).body);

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
    const company = await api.createCompany(`charges-${companyNumber}`);
    companyId = company.companyId;
    owner = await api.join(company.token);
    ids = { member: '', level: '', rate: '', payer: '', reason: '' };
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
    ids.rate = await add('rateSchedules', RATE);
    ids.payer = await payer('Golden Plan');
    ids.reason = await add('noShowReasons', {
      code: 'GONE',
      label: 'Already gone',
      billable: true,
      sortOrder: 1,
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
  });

  it('saves the price of a finished trip line by line', async () => {
    const tripId = await finished();
    expect((await list()).items).toMatchObject([{ trip: { id: tripId }, charge: null }]);
    const before = await open(tripId);
    expect(before).toMatchObject({ charge: null, problem: null, rateName: 'Standard' });

    await save(tripId, '87.74');
    const { charge, rates } = await open(tripId);
    expect(charge).toMatchObject({
      total: '87.74',
      loadedMiles: '6.21',
      isOutdated: false,
      lines: [
        { type: 'BASE', code: 'A0130', amount: '50.00' },
        { type: 'LOADED_MILES', units: '6.21', rate: '3.26', amount: '20.24' },
        { type: 'WAIT', units: '15.00', amount: '7.50' },
        { type: 'ESCORT', amount: '10.00' },
      ],
    });
    expect(rates).toEqual(before.rates);
    expect((await list()).total).toBe(0);
    expect(await list('state=CHARGED')).toMatchObject({ total: 1, sum: '87.74' });
    const event = await api.client.auditEvent.findFirstOrThrow({
      where: { companyId, entityType: 'trip_charge' },
    });
    expect(event).toMatchObject({ action: 'CREATE', after: { total: '87.74', waitMinutes: 15 } });
  });

  it('keeps the old prices until a person asks for the new ones', async () => {
    const tripId = await finished();
    await save(tripId, '87.74');
    await owner
      .put(path(`records/rateSchedules/${ids.rate}`))
      .send({ ...RATE, baseFare: '60.00' })
      .expect(200);
    const opened = await open(tripId);
    expect(opened.rates?.baseFare).toBe('50.00');
    expect(opened.newRates?.baseFare).toBe('60.00');

    await save(tripId, '80.24', { waitMinutes: 0 });
    expect(codeOf((await put(tripId, { expectedTotal: '87.74', useNewRates: true })).body)).toBe(
      'charge_changed',
    );
    await save(tripId, '97.74', { useNewRates: true });
    expect(await open(tripId)).toMatchObject({ newRates: null, charge: { total: '97.74' } });
    expect(await api.client.tripChargeLine.count({ where: { companyId } })).toBe(4);
  });

  it('uses the special price of the payer for a level of service', async () => {
    const level = {
      capacityUnits: 1,
      requiresLift: false,
      requiresAttendant: false,
      sortOrder: 1,
      status: 'ACTIVE',
    };
    const ambulance = await add('levelsOfService', {
      ...level,
      name: 'Ambulance',
      positionType: 'STRETCHER',
      isAmbulance: true,
    });
    const rate = await add('rateSchedules', {
      ...RATE,
      name: 'Ambulances',
      baseFare: '200.00',
      baseCode: 'A0428',
    });
    const special = { payerId: ids.payer, levelOfServiceId: ambulance, rateScheduleId: rate };
    await add('levelRates', special);
    const twice = await owner.post(path('records/levelRates')).send(special).expect(409);
    expect(twice.body).toMatchObject({ error: { fields: { levelOfServiceId: 'taken' } } });

    const byAmbulance = await finished({ levelOfServiceId: ambulance });
    expect(await open(byAmbulance)).toMatchObject({ rateName: 'Ambulances', problem: null });
    await save(byAmbulance, '237.74');
    expect((await open(byAmbulance)).charge?.lines[0]).toMatchObject({
      code: 'A0428',
      amount: '200.00',
    });
    // All other rides, and other payers, keep the usual prices.
    expect((await open(await finished())).rateName).toBe('Standard');
    const other = await payer('Silver Plan');
    const elsewhere = await finished({ levelOfServiceId: ambulance, payerId: other });
    expect((await open(elsewhere)).rateName).toBe('Standard');

    // A payer can also have prices only for some kinds of rides.
    const only = await payer('Ambulance Plan', { rateScheduleId: null });
    await add('levelRates', { ...special, payerId: only });
    const trip = { payerId: only };
    expect((await open(await finished(trip))).problem).toBe('no_rate');
    expect(await open(await finished({ ...trip, levelOfServiceId: ambulance }))).toMatchObject({
      problem: null,
      rateName: 'Ambulances',
    });
  });

  it('takes the price of the new level of service after a correction', async () => {
    const tripId = await finished();
    await save(tripId, '87.74');
    const level = await add('levelsOfService', {
      name: 'Wheelchair',
      positionType: 'WHEELCHAIR',
      capacityUnits: 1,
      requiresLift: true,
      isAmbulance: false,
      requiresAttendant: false,
      sortOrder: 1,
      status: 'ACTIVE',
    });
    const rate = await add('rateSchedules', { ...RATE, name: 'Wheelchairs', baseFare: '70.00' });
    await add('levelRates', {
      payerId: ids.payer,
      levelOfServiceId: level,
      rateScheduleId: rate,
    });
    const { input, version, done } = openedTripSchema.parse(
      (await owner.get(path(`trips/${tripId}`))).body,
    );
    await owner
      .post(path(`trips/${tripId}/correct-details`))
      .send({
        ...input,
        version,
        levelOfServiceId: level,
        reason: 'x',
        driverId: done.driverId,
        pickedUpAt: `${DAY}T09:00`,
        droppedOffAt: `${DAY}T10:30`,
      })
      .expect(200);
    expect(await open(tripId)).toMatchObject({
      rateName: 'Wheelchairs',
      charge: { total: '87.74', isOutdated: true },
    });
    expect(codeOf((await put(tripId, { expectedTotal: '87.74' }).expect(409)).body)).toBe(
      'charge_changed',
    );
    await save(tripId, '107.74');
  });

  it('asks for a new check after a correction, and charges nothing for a cancelled trip', async () => {
    const tripId = await finished();
    await save(tripId, '87.74');
    const { input, version, done } = openedTripSchema.parse(
      (await owner.get(path(`trips/${tripId}`))).body,
    );
    await owner
      .post(path(`trips/${tripId}/correct-details`))
      .send({
        ...input,
        version,
        escorts: 0,
        reason: 'x',
        driverId: done.driverId,
        pickedUpAt: `${DAY}T09:00`,
        droppedOffAt: `${DAY}T10:30`,
      })
      .expect(200);
    expect(await list()).toMatchObject({ total: 1, items: [{ charge: { isOutdated: true } }] });
    expect((await list('state=ALL')).sum).toBe('0.00');
    await save(tripId, '77.74');
    expect((await list()).total).toBe(0);

    await owner
      .post(path(`trips/${tripId}/correct`))
      .send({ from: 'COMPLETED', to: 'CANCELLED', reason: 'x' })
      .expect(200);
    expect(await open(tripId)).toMatchObject({ notBilledReason: 'cancelled' });
    await save(tripId, '0.00');
    expect((await open(tripId)).charge).toMatchObject({
      total: '0.00',
      lines: [],
      notBilledReason: 'cancelled',
    });
  });

  it('suggests the miles of the same route', async () => {
    await save(await finished(), '87.74');
    const again = await finished();
    expect((await open(again)).suggestion).toMatchObject({ loadedMiles: '6.21', milesFrom: DAY });
    const other = await finished({ dropoffAddress: '9 Elm St' });
    expect((await open(other)).suggestion.loadedMiles).toBeNull();
    const withStop = await finished({ stops: [{ address: '3 Pine Rd' }] });
    expect((await open(withStop)).suggestion.loadedMiles).toBeNull();
  });

  describe('a trip of today', () => {
    /** A trip that went through these steps, from a planned pickup an hour ago. */
    async function driven(steps: string[], payerId = ids.payer): Promise<string> {
      const { timezone } = await api.client.companySettings.findUniqueOrThrow({
        where: { companyId },
      });
      const hourAgo = new Date(Date.now() - 3_600_000);
      const local = new Intl.DateTimeFormat('en-CA', {
        timeZone: timezone,
        dateStyle: 'short',
        timeStyle: 'short',
        hourCycle: 'h23',
      }).format(hourAgo);
      const [serviceDate, pickupTime] = local.split(', ');
      const response = await owner.post(path('trips')).send({
        memberId: ids.member,
        serviceDate,
        willCall: false,
        pickupTime,
        windowMinutes: 120,
        pickupAddress: '1 Main St',
        dropoffAddress: '2 Oak Ave',
        stops: [],
        levelOfServiceId: ids.level,
        payerId,
        escorts: 0,
        careAttendants: 0,
        returnTrip: 'NONE',
      });
      expect(response.status, JSON.stringify(response.body)).toBe(201);
      const id = z.array(tripSchema).parse(response.body)[0]?.id ?? expect.fail('no trip');
      const runId = await add('runs', {
        name: crypto.randomUUID(),
        serviceDate,
        startTime: '00:00',
        endTime: '23:59',
        attendants: 0,
        status: 'PLANNED',
      });
      await owner
        .put(path(`trips/${id}/run`))
        .send({ runId })
        .expect(200);
      let from = 'ASSIGNED';
      for (const to of steps) {
        const noShowReasonId = to === 'NO_SHOW' ? ids.reason : null;
        await owner
          .post(path(`trips/${id}/step`))
          .send({ from, to, noShowReasonId })
          .expect(200);
        from = to;
      }
      return id;
    }
    /** The history cannot be changed, so this adds one more arrival. The last one counts. */
    const arrivedMinutesAgo = (tripId: string, minutes: number) =>
      api.client.tripEvent.create({
        data: {
          companyId,
          tripId,
          fromStatus: 'EN_ROUTE',
          toStatus: 'ARRIVED',
          actorName: 'Test',
          createdAt: new Date(Date.now() - minutes * 60_000),
        },
      });

    it('suggests the real waiting time', async () => {
      const tripId = await driven(['EN_ROUTE', 'ARRIVED', 'ON_BOARD', 'COMPLETED']);
      await arrivedMinutesAgo(tripId, 20);
      const { suggestion } = await open(tripId);
      expect(suggestion.waitMinutes).toBeGreaterThanOrEqual(19);
      expect(suggestion.waitMinutes).toBeLessThanOrEqual(20);
    });

    it('charges a no-show only by the rules of the payer', async () => {
      const steps = ['EN_ROUTE', 'ARRIVED', 'NO_SHOW'];
      const tripId = await driven(steps);
      // The company asks for five minutes of waiting.
      expect((await open(tripId)).notBilledReason).toBe('waited_too_short');
      await save(tripId, '0.00');
      expect((await open(tripId)).charge).toMatchObject({
        notBilledReason: 'waited_too_short',
        loadedMiles: '0.00',
      });
      await arrivedMinutesAgo(tripId, 6);
      expect((await open(tripId)).notBilledReason).toBeNull();
      await save(tripId, '25.00');

      const never = await driven(steps, await payer('Never', { paysNoShow: false }));
      expect((await open(never)).notBilledReason).toBe('payer_does_not_pay');
    });

    it('bills a no-show without an arrival only after another person approved it', async () => {
      const careful = await payer('Careful', { noShowWithoutArrival: 'WITH_APPROVAL' });
      // The driver never pressed "arrived", and the trip was corrected later.
      const tripId = await driven(['CANCELLED'], careful);
      const correct = (from: string, to: string) =>
        owner
          .post(path(`trips/${tripId}/correct`))
          .send({ from, to, reason: 'x', noShowReasonId: to === 'NO_SHOW' ? ids.reason : null })
          .expect(200);
      const ask = (by = owner, id = tripId) =>
        by.post(path(`charges/${id}/approval`)).send({ reason: 'The clinic confirmed it' });
      const answer = (by: Browser, body: object) =>
        by.post(path(`charges/${tripId}/approval/answer`)).send(body);
      const boss = await employee(['invoices:view', 'tripCorrections:edit']);

      expect(codeOf((await ask().expect(409)).body)).toBe('approval_not_needed');
      await correct('LATE_CANCEL', 'NO_SHOW');
      expect(await open(tripId)).toMatchObject({
        notBilledReason: 'needs_approval',
        approval: null,
      });
      await save(tripId, '0.00');
      expect(codeOf((await answer(boss, { approve: true }).expect(409)).body)).toBe(
        'approval_answered',
      );
      await ask(boss).expect(403);
      await ask().expect(204);
      expect(codeOf((await ask().expect(409)).body)).toBe('approval_asked');
      expect(await list('state=APPROVAL')).toMatchObject({ total: 1, toApprove: 0 });
      const forBoss = await boss.get(path('charges')).expect(200);
      expect(chargePageSchema.parse(forBoss.body).toApprove).toBe(1);

      expect(codeOf((await answer(owner, { approve: true }).expect(409)).body)).toBe(
        'approval_own',
      );
      await answer(await employee(['invoices:edit']), { approve: true }).expect(403);
      expect((await answer(boss, { approve: false }).expect(400)).body).toHaveProperty([
        'error',
        'fields',
        'answer',
      ]);
      await answer(boss, { approve: false, answer: 'No proof' }).expect(204);
      expect(await open(tripId)).toMatchObject({
        notBilledReason: 'needs_approval',
        approval: { status: 'REFUSED', answer: 'No proof', answeredBy: 'Test Person', isOwn: true },
      });

      await ask().expect(204);
      await answer(boss, { approve: true }).expect(204);
      expect((await list()).items).toMatchObject([
        { trip: { id: tripId }, charge: { isOutdated: true } },
      ]);
      expect((await open(tripId)).notBilledReason).toBeNull();
      await save(tripId, '25.00');

      // The approval was for the trip as it was then.
      await correct('NO_SHOW', 'LATE_CANCEL');
      await correct('LATE_CANCEL', 'NO_SHOW');
      expect(await open(tripId)).toMatchObject({
        notBilledReason: 'needs_approval',
        approval: { status: 'REFUSED' },
      });
    });

    it('charges the fee of a late cancel, and nothing when it was not late', async () => {
      const late = await driven(['CANCELLED']);
      await save(late, '15.00');
      expect((await open(late)).charge?.lines).toMatchObject([{ type: 'LATE_CANCEL' }]);
      const started = await driven(['EN_ROUTE']);
      expect(codeOf((await owner.get(path(`charges/${started}`)).expect(409)).body)).toBe(
        'nothing_to_charge',
      );
    });
  });

  it('needs a payer with prices, miles and the total that the person saw', async () => {
    const noPayer = await finished({ payerId: null });
    expect(await open(noPayer)).toMatchObject({ problem: 'no_payer', rates: null });
    expect(codeOf((await put(noPayer, { expectedTotal: '0.00' }).expect(409)).body)).toBe(
      'no_payer',
    );
    const noRate = await finished({ payerId: await payer('Bare', { rateScheduleId: null }) });
    expect((await open(noRate)).problem).toBe('no_rate');

    const tripId = await finished();
    for (const [change, field] of [
      [{ loadedMiles: '0' }, 'loadedMiles'],
      [{ loadedMiles: '2000.01' }, 'loadedMiles'],
      [{ loadedMiles: '-1' }, 'loadedMiles'],
      [{ waitMinutes: 1.5 }, 'waitMinutes'],
    ] as const) {
      const response = await put(tripId, { expectedTotal: '87.74', ...change }).expect(400);
      expect(response.body).toHaveProperty(['error', 'fields', field]);
    }
    expect(codeOf((await put(tripId, { expectedTotal: '1.00' }).expect(409)).body)).toBe(
      'charge_changed',
    );
    expect(await api.client.tripCharge.count({ where: { companyId } })).toBe(0);
  });

  it('gives the page the same result as the server', async () => {
    const tripId = await finished();
    const { rates, trip } = await open(tripId);
    const { total } = calculateCharge(
      { ...INPUT, status: trip.status, escorts: trip.escorts, noShowProblem: null },
      rates ?? expect.fail('no rates'),
    );
    await save(tripId, total);
  });

  it('keeps companies apart, checks rights and protects used records', async () => {
    const tripId = await finished();
    const body = { ...INPUT, expectedTotal: '87.74' };
    const dispatcher = await employee(['dispatch:edit', 'trips:edit', 'payers:edit']);
    await dispatcher.get(path('charges')).expect(403);
    await dispatcher.get(path(`charges/${tripId}`)).expect(403);
    const reader = await employee(['invoices:view']);
    await reader.get(path(`charges/${tripId}`)).expect(200);
    await put(tripId, body, reader).expect(403);
    await put(tripId, body, await employee(['invoices:edit'])).expect(204);

    const other = await api.createCompany(`foreign-${companyNumber}`);
    const stranger = await api.join(other.token);
    await stranger.get(path(`charges/${tripId}`, other.companyId)).expect(404);
    await stranger
      .put(path(`charges/${tripId}`, other.companyId))
      .send(body)
      .expect(404);
    const foreign = await stranger.get(path('charges?state=ALL', other.companyId)).expect(200);
    expect(chargePageSchema.parse(foreign.body)).toMatchObject({ total: 0, sum: '0.00' });
    await stranger.get(path('charges')).expect(404);

    const used = await owner.delete(path(`records/rateSchedules/${ids.rate}`)).expect(409);
    expect(codeOf(used.body)).toBe('in_use');
  });

  describe('of many trips together', () => {
    const ready = async (query = '') =>
      readyChargesSchema.parse((await owner.get(path(`charges/ready?${query}`)).expect(200)).body);
    const saveMany = (items: object[], by = owner) => by.post(path('charges')).send({ items });
    const item = (tripId: string, loadedMiles: string, expectedTotal: string) => ({
      tripId,
      loadedMiles,
      waitMinutes: 0,
      expectedTotal,
    });

    it('suggests the miles of the payer, or of the same route', async () => {
      const old = await finished();
      await save(old, '87.74');
      const listed = await finished({ payerMiles: '7.5' });
      const same = await finished();
      const unknown = await finished({ dropoffAddress: '9 New St' });
      const noPayer = await finished({ payerId: null });
      await finished({ serviceDate: '2026-02-20' });

      const answer = await ready(`from=${DAY}&to=${DAY}`);
      expect(
        Object.fromEntries(answer.items.map(({ trip, suggestion }) => [trip.id, suggestion])),
      ).toEqual({
        [listed]: { loadedMiles: '7.50', milesBy: 'payer', milesFrom: null, waitMinutes: null },
        [same]: { loadedMiles: '6.21', milesBy: 'route', milesFrom: DAY, waitMinutes: null },
        [unknown]: { loadedMiles: null, milesBy: null, milesFrom: null, waitMinutes: null },
      });
      expect(answer).toMatchObject({ others: 1, later: 0 });
      expect(answer.items.map(({ trip }) => trip.id)).not.toContain(noPayer);
      expect((await open(listed)).suggestion).toMatchObject({ loadedMiles: '7.50' });
    });

    it('saves them line by line', async () => {
      const first = await finished();
      const second = await finished();
      // 50.00 + 3.26 a mile + 10.00 for the escort.
      await saveMany([item(first, '10', '92.60'), item(second, '1.5', '64.89')]).expect(204);
      const { charge } = await open(second);
      expect(charge).toMatchObject({
        total: '64.89',
        loadedMiles: '1.50',
        deadheadMiles: '0.00',
        lines: [{ type: 'BASE' }, { type: 'LOADED_MILES', amount: '4.89' }, { type: 'ESCORT' }],
      });
      expect(await list('state=CHARGED')).toMatchObject({ total: 2, sum: '157.49' });
      const events = await api.client.auditEvent.findMany({
        where: { companyId, entityType: 'trip_charge' },
      });
      expect(events).toHaveLength(2);
    });

    it('saves all or none', async () => {
      const first = await finished();
      const second = await finished();
      const good = item(first, '10', '92.60');
      const refused = async (other: object, status: number) => {
        const response = await saveMany([good, other]);
        expect(response.status).toBe(status);
        expect((await list('state=CHARGED')).total).toBe(0);
        return response.body as unknown;
      };
      expect(codeOf(await refused(item(second, '10', '1.00'), 409))).toBe('charge_changed');
      await refused(item(second, '0', '60.00'), 400);
      await refused(good, 400);
      await refused(item(ids.member, '10', '92.60'), 404);

      await saveMany([good]).expect(204);
      expect(codeOf((await saveMany([good]).expect(409)).body)).toBe('charge_changed');
    });

    it('is only for people who bill, and only for their own company', async () => {
      const tripId = await finished();
      const reader = await employee(['invoices:view']);
      await reader.get(path('charges/ready')).expect(403);
      await saveMany([item(tripId, '10', '92.60')], reader).expect(403);

      const other = await api.createCompany(`charges-foreign-${companyNumber}`);
      const stranger = await api.join(other.token);
      await stranger
        .post(path('charges', other.companyId))
        .send({ items: [item(tripId, '10', '92.60')] })
        .expect(404);
    });
  });
});
