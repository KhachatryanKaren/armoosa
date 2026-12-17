import {
  answerFileResultSchema,
  claimBatchPageSchema,
  claimDownloadSchema,
  claimFormsSchema,
  claimPreviewSchema,
  claimSetupSchema,
  createdInvitationSchema,
  invoicePreviewSchema,
  openedChargeSchema,
  openedClaimBatchSchema,
  openedTripSchema,
  recordSchema,
  reportSchema,
  tripSchema,
  type RecordKind,
} from '@armoosa/contracts';
import type { Permission } from '@armoosa/domain';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { decrypt, encrypt } from '../common/encryption.js';
import {
  EXACT_RATES,
  NO_AMBULANCE,
  NO_CLAIMS,
  startTestApi,
  type Browser,
  type TestApi,
} from '../testing.js';

const DAY = '2026-01-20';
const PERIOD = { from: '2026-01-01', to: '2026-01-31' };
const FOREIGN_ID = '01900000-0000-7000-8000-000000000000';

const SETUP = {
  name: 'Sun Rides LLC',
  npi: '1234567893',
  taxId: '12-3456789',
  taxonomy: '343900000x',
  street: '10 Sunset Blvd',
  city: 'Glendale',
  state: 'CA',
  zip: '91204-1234',
  contactName: 'Billing Office',
  phone: '(818) 555-0100',
  submitterIdType: 'MUTUAL',
  submitterId: 'SUN01',
  receiverIdType: 'TAX_ID',
  receiverId: '987654321',
  receiverName: 'Clearing House',
  signaturesOnFile: true,
  isTest: false,
};

describe('claims', () => {
  let api: TestApi;
  let owner: Browser;
  let companyId: string;
  let companyNumber = 0;
  let ids: Record<'member' | 'level' | 'rate' | 'payer' | 'authorization', string>;

  const path = (rest: string, company = companyId) => `/api/v1/companies/${company}/${rest}`;

  async function add(kind: RecordKind, fields: object): Promise<string> {
    const response = await owner.post(path(`records/${kind}`)).send(fields);
    expect(response.status, `${kind}: ${JSON.stringify(response.body)}`).toBe(201);
    return recordSchema.parse(response.body).id;
  }

  const payerFields = (name: string, change: object = {}) => ({
    ...NO_CLAIMS,
    name,
    type: 'MEDICAID',
    payerIdentifier: '610442',
    requiresAuthorization: true,
    rateScheduleId: ids.rate,
    paysNoShow: true,
    noShowWaitFrom: 'ARRIVAL',
    noShowLateGraceMinutes: 0,
    noShowEvidence: 'NONE',
    noShowWithoutArrival: 'NEVER',
    claimType: 'CLAIM_MEDICAID',
    status: 'ACTIVE',
    ...change,
  });
  const changePayer = (change: object) =>
    owner
      .put(path(`records/payers/${ids.payer}`))
      .send(payerFields('Golden Plan', change))
      .expect(200);

  /** A completed trip of the past. It costs 50.00 and 2.00 for every mile. */
  async function finished(change: object = {}): Promise<string> {
    const response = await owner.post(path('trips/outside')).send({
      memberId: ids.member,
      serviceDate: DAY,
      pickupTime: '09:00',
      dropoffTime: '10:30',
      pickupLabel: 'Home',
      pickupAddress: '1 Main St, Glendale, CA 91204',
      dropoffLabel: 'Clinic',
      dropoffAddress: '2 Oak Ave, Burbank, CA 91502',
      stops: [],
      levelOfServiceId: ids.level,
      payerId: ids.payer,
      authorizationId: ids.authorization,
      escorts: 0,
      careAttendants: 0,
      ...change,
    });
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    return tripSchema.parse(response.body).id;
  }

  const putCharge = (tripId: string, miles: number) =>
    owner.put(path(`charges/${tripId}`)).send({
      loadedMiles: String(miles),
      deadheadMiles: '0',
      waitMinutes: 0,
      useNewRates: false,
      expectedTotal: (50 + 2 * miles).toFixed(2),
    });
  async function charged(miles: number, change: object = {}): Promise<string> {
    const tripId = await finished(change);
    await putCharge(tripId, miles).expect(204);
    return tripId;
  }
  const chargeOf = async (tripId: string) =>
    openedChargeSchema.parse((await owner.get(path(`charges/${tripId}`)).expect(200)).body);

  const saveSetup = (change: object = {}, by = owner) =>
    by.put(path('claims/setup')).send({ ...SETUP, ...change });
  const preview = async (payerId = ids.payer) =>
    claimPreviewSchema.parse(
      (
        await owner
          .get(path(`claims/preview?payerId=${payerId}&from=${PERIOD.from}&to=${PERIOD.to}`))
          .expect(200)
      ).body,
    );
  const create = (expectedTotal: string, change: object = {}, by = owner) =>
    by
      .post(path('claims/batches'))
      .send({ ...PERIOD, payerId: ids.payer, expectedTotal, isTest: false, ...change });
  const batch = async (expectedTotal: string, change: object = {}): Promise<string> =>
    z.object({ id: z.string() }).parse((await create(expectedTotal, change).expect(201)).body).id;
  const open = async (id: string) =>
    openedClaimBatchSchema.parse((await owner.get(path(`claims/batches/${id}`)).expect(200)).body);
  const list = async (state = 'ALL') =>
    claimBatchPageSchema.parse(
      (await owner.get(path(`claims/batches?state=${state}`)).expect(200)).body,
    );
  const download = async (id: string) => {
    const response = await owner.get(path(`claims/batches/${id}/file`)).expect(200);
    const { name, content } = claimDownloadSchema.parse(response.body);
    return { name, rows: content.split('~') };
  };
  const step = (id: string, rest: string, body: object) =>
    owner.post(path(`claims/batches/${id}${rest}`)).send(body);

  const codeOf = (body: unknown) =>
    z.object({ error: z.object({ code: z.string() }) }).parse(body).error.code;

  async function correct(tripId: string) {
    const { input, version, done } = openedTripSchema.parse(
      (await owner.get(path(`trips/${tripId}`))).body,
    );
    return owner.post(path(`trips/${tripId}/correct-details`)).send({
      ...input,
      version,
      reason: 'x',
      driverId: done.driverId,
      pickedUpAt: `${DAY}T09:05`,
      droppedOffAt: `${DAY}T10:30`,
    });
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

  beforeAll(async () => {
    api = await startTestApi();
  });

  afterAll(async () => {
    await api.close();
  });

  beforeEach(async () => {
    companyNumber += 1;
    const company = await api.createCompany(`claims-${companyNumber}`);
    companyId = company.companyId;
    owner = await api.join(company.token);
    ids = { member: '', level: '', rate: '', payer: '', authorization: '' };
    ids.level = await add('levelsOfService', {
      name: 'Wheelchair',
      positionType: 'WHEELCHAIR',
      capacityUnits: 1,
      requiresLift: true,
      isAmbulance: false,
      requiresAttendant: false,
      sortOrder: 0,
      status: 'ACTIVE',
    });
    ids.rate = await add('rateSchedules', {
      ...EXACT_RATES,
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
      baseCode: 'A0130',
      mileageCode: 'A0380',
      status: 'ACTIVE',
    });
    ids.payer = await add('payers', payerFields('Golden Plan'));
    ids.member = await add('members', {
      firstName: 'Rose',
      lastName: 'Stone',
      memberNumber: '90000000A',
      birthDate: '1950-02-03',
      sex: 'FEMALE',
      street: '1 Main St',
      city: 'Glendale',
      state: 'CA',
      zip: '91204',
      requiresAttendant: false,
      escorts: 0,
      careAttendants: 0,
      status: 'ACTIVE',
    });
    ids.authorization = await add('authorizations', {
      ...NO_AMBULANCE,
      memberId: ids.member,
      payerId: ids.payer,
      number: 'PA-77',
      validFrom: '2026-01-01',
      validTo: '2026-12-31',
      diagnosisCodes: 'N18.6',
    });
  });

  it('starts the set-up with the details of the company and checks the numbers', async () => {
    await api.client.companySettings.update({
      where: { companyId },
      data: { billingAddress: '10 Sunset Blvd\nGlendale, CA 91204', billingPhone: '8185550100' },
    });
    const read = async () =>
      claimSetupSchema.parse((await owner.get(path('claims/setup')).expect(200)).body);
    expect(await read()).toMatchObject({
      name: `claims-${companyNumber}`,
      taxonomy: '343900000X',
      street: '10 Sunset Blvd',
      city: 'Glendale',
      zip: '91204',
      phone: '8185550100',
      npi: null,
      signaturesOnFile: false,
      isTest: true,
    });

    const wrong = await saveSetup({ npi: '1234567890', taxId: '12' }).expect(400);
    expect(wrong.body).toMatchObject({
      error: { fields: { npi: 'invalid_npi', taxId: 'invalid_ein' } },
    });
    await saveSetup().expect(200);
    expect(await read()).toMatchObject({
      npi: '1234567893',
      taxId: '123456789',
      taxonomy: '343900000X',
      phone: '8185550100',
      isTest: false,
    });
  });

  it('claims the priced trips of a payer and writes them into a file', async () => {
    await saveSetup().expect(200);
    const first = await charged(10);
    const second = await charged(5.25, { pickupTime: '13:00', dropoffTime: '13:40' });
    await charged(1, { serviceDate: '2026-02-01' });
    const unpriced = await finished();

    expect(await preview()).toMatchObject({
      claims: 2,
      trips: 2,
      total: '130.50',
      isTest: false,
      missingSetup: [],
      payerProblems: [],
      notReady: 1,
      notReadyTrips: [{ tripId: unpriced, memberName: 'Rose Stone', problems: ['no_price'] }],
    });

    const id = await batch('130.50');
    const opened = await open(id);
    expect(opened.batch).toMatchObject({
      number: 1,
      state: 'READY',
      payerName: 'Golden Plan',
      claims: 2,
      trips: 2,
      total: '130.50',
      sentAt: null,
    });
    expect(opened.claims).toMatchObject([
      { number: 'C000001', memberName: 'Rose Stone', codes: ['A0130', 'A0380'], total: '70.00' },
      { number: 'C000002', serviceDate: DAY, total: '60.50', cancelReason: null },
    ]);
    expect((await list()).items).toEqual([opened.batch]);

    const { name, rows } = await download(id);
    expect(name).toBe('837P-000001.txt');
    expect(rows[0]).toMatch(/^ISA\*00\* {10}\*00\* {10}\*ZZ\*SUN01 {10}\*30\*987654321 {6}\*/);
    expect(rows).toEqual(
      expect.arrayContaining([
        'NM1*85*2*SUN RIDES LLC*****XX*1234567893',
        'NM1*IL*1*STONE*ROSE****MI*90000000A',
        'REF*G1*PA-77',
        'HI*ABK:N186',
        'CLM*C000001*70***41:B:1*Y*A*Y*Y',
        'NTE*ADD*PU 0900 DO 1030',
        'N3*2 OAK AVE',
      ]),
    );

    // The trips are billed now, so nothing about them can change and nobody can bill them again.
    expect(await chargeOf(first)).toMatchObject({ claim: { batchId: id, number: 'C000001' } });
    expect(codeOf((await putCharge(second, 9).expect(409)).body)).toBe('trip_claimed');
    expect(codeOf((await correct(second)).body)).toBe('trip_claimed');
    expect(await preview()).toMatchObject({ claims: 0, total: '0.00', notReady: 1 });
    const invoice = await owner
      .get(path(`invoices/preview?payerId=${ids.payer}&from=${PERIOD.from}&to=${PERIOD.to}`))
      .expect(200);
    expect(invoicePreviewSchema.parse(invoice.body)).toMatchObject({ trips: 0 });
    expect(codeOf((await create('130.50').expect(409)).body)).toBe('claim_empty');
  });

  it('keeps diagnoses encrypted, and the file does not change with the records', async () => {
    await saveSetup().expect(200);
    await charged(10);
    const id = await batch('70.00');
    const { content } = await api.client.claimBatch.findUniqueOrThrow({ where: { id } });
    expect(content).not.toMatch(/N186|Stone|90000000A/i);

    const { rows } = await download(id);
    await saveSetup({ name: 'Other name' }).expect(200);
    await changePayer({ claimPlaceOfService: '99', payerIdentifier: 'X' });
    expect((await download(id)).rows).toEqual(rows);
  });

  it('puts the trips of a day on one claim when the payer wants it', async () => {
    await saveSetup().expect(200);
    await changePayer({ claimPerDay: true });
    const there = await charged(10);
    const back = await charged(10, { pickupTime: '13:00', dropoffTime: '13:40' });
    await charged(10, { serviceDate: '2026-01-21' });
    expect(await preview()).toMatchObject({ claims: 2, trips: 3, total: '210.00' });
    const id = await batch('210.00');
    expect((await open(id)).claims.map(({ tripNumbers, total }) => [tripNumbers, total])).toEqual([
      [[1, 2], '140.00'],
      [[3], '70.00'],
    ]);
    expect((await chargeOf(there)).claim).toEqual((await chargeOf(back)).claim);
  });

  it('tells what is missing and creates nothing until it is complete', async () => {
    await charged(10);
    expect((await preview()).missingSetup).toContain('npi');
    expect(codeOf((await create('70.00', { isTest: true }).expect(409)).body)).toBe(
      'claim_setup_missing',
    );
    await saveSetup().expect(200);
    await changePayer({ claimType: 'NO_CLAIMS' });
    expect((await preview()).payerProblems).toEqual(['no_claims']);
    expect(codeOf((await create('70.00').expect(409)).body)).toBe('claim_setup_missing');
    await changePayer({});

    const unclear = await charged(10, { dropoffAddress: 'the clinic', authorizationId: null });
    expect((await preview()).notReadyTrips).toMatchObject([
      { tripId: unclear, problems: ['authorization', 'diagnosis', 'dropoff_address'] },
    ]);
    await api.client.member.update({ where: { id: ids.member }, data: { birthDate: null } });
    expect((await preview()).notReadyTrips[0]?.problems).toEqual(['birth_date']);
    await api.client.member.update({
      where: { id: ids.member },
      data: { birthDate: new Date('1950-02-03') },
    });
    expect(codeOf((await create('69.00').expect(409)).body)).toBe('claim_changed');
    expect(codeOf((await create('70.00', { isTest: true }).expect(409)).body)).toBe(
      'claim_changed',
    );
    expect((await list()).total).toBe(0);
  });

  it('asks for the doctor when the payer needs one, and puts the doctor on the claim', async () => {
    await saveSetup().expect(200);
    await changePayer({ claimNeedsReferrer: true });
    const tripId = await charged(10);
    expect(await preview()).toMatchObject({
      claims: 0,
      notReadyTrips: [{ tripId, problems: ['referrer'] }],
    });

    const saveDoctor = (referrerNpi: string) =>
      owner.put(path(`records/authorizations/${ids.authorization}`)).send({
        ...NO_AMBULANCE,
        memberId: ids.member,
        payerId: ids.payer,
        number: 'PA-77',
        validFrom: '2026-01-01',
        validTo: '2026-12-31',
        diagnosisCodes: 'N18.6',
        referrerFirstName: 'Ana',
        referrerLastName: 'Ruiz',
        referrerNpi,
      });
    expect((await saveDoctor('1234567890').expect(400)).body).toMatchObject({
      error: { fields: { referrerNpi: 'invalid_npi' } },
    });
    await saveDoctor('1234 567 893').expect(200);
    const id = await batch('70.00');
    expect((await download(id)).rows).toContain('NM1*DN*1*RUIZ*ANA****XX*1234567893');
  });

  it('asks why an ambulance was needed and puts its details on the claim', async () => {
    await saveSetup().expect(200);
    const level = await add('levelsOfService', {
      name: 'Ambulance',
      positionType: 'STRETCHER',
      capacityUnits: 1,
      requiresLift: false,
      requiresAttendant: true,
      isAmbulance: true,
      sortOrder: 1,
      status: 'ACTIVE',
    });
    await api.client.member.update({ where: { id: ids.member }, data: { weightLb: 154 } });
    const tripId = await charged(10, { levelOfServiceId: level });
    const van = await charged(5, { pickupTime: '13:00', dropoffTime: '13:40' });
    expect(await preview()).toMatchObject({
      claims: 1,
      notReadyTrips: [{ tripId, problems: ['ambulance_reason'] }],
    });

    const saveOrder = (change: object) =>
      owner.put(path(`records/authorizations/${ids.authorization}`)).send({
        memberId: ids.member,
        payerId: ids.payer,
        number: 'PA-77',
        isOwnNumber: false,
        validFrom: '2026-01-01',
        validTo: '2026-12-31',
        diagnosisCodes: 'N18.6',
        ambulanceReason: 'NEAREST_FACILITY',
        ambulanceConditions: 'MOVED_BY_STRETCHER,NEEDS_AMBULANCE',
        stretcherPurpose: 'Cannot sit up',
        ...change,
      });
    expect((await saveOrder({ ambulanceConditions: 'HUNGRY' }).expect(400)).body).toMatchObject({
      error: { fields: { ambulanceConditions: 'invalid' } },
    });
    await saveOrder({}).expect(200);
    // What is known about the health of a passenger is never readable in the database.
    const saved = await api.client.authorization.findUniqueOrThrow({
      where: { id: ids.authorization },
    });
    expect(JSON.stringify(saved)).not.toMatch(/STRETCHER|sit up/);

    await changePayer({ claimPerDay: true });
    const rows = (await download(await batch('130.00'))).rows;
    const details = rows.filter((row) => /^(CLM|CR1|CRC)/.test(row));
    expect(details).toEqual([
      'CLM*C000001*70***41:B:1*Y*A*Y*Y',
      'CR1*LB*154**A*DH*10****CANNOT SIT UP',
      'CRC*07*Y*09*04',
      'CLM*C000002*60***41:B:1*Y*A*Y*Y',
    ]);
    expect(await chargeOf(van)).toMatchObject({ claim: { number: 'C000002' } });

    // A number that the payer does not know is not a number for the payer.
    await saveOrder({ isOwnNumber: true }).expect(200);
    const other = await charged(1);
    expect((await preview()).notReadyTrips).toMatchObject([
      { tripId: other, problems: ['authorization'] },
    ]);
    await changePayer({ requiresAuthorization: false });
    const second = (await download(await batch('52.00'))).rows;
    expect(second).toContain('HI*ABK:N186');
    expect(second.filter((row) => row.startsWith('REF*G1'))).toEqual([]);
  });

  it('opens files that were saved before the doctor and the ambulance were added', async () => {
    await saveSetup().expect(200);
    await charged(10);
    const id = await batch('70.00');
    const { content } = await api.client.claimBatch.findUniqueOrThrow({ where: { id } });
    const place = `${companyId}:claim_batch:content`;
    const old = ['"referrer":null,', '"ambulance":null,', '"miles":null,'].reduce(
      (text, field) => text.replace(field, ''),
      decrypt(content, place),
    );
    expect(old).not.toMatch(/referrer|ambulance|miles/);
    await api.client.claimBatch.update({ where: { id }, data: { content: encrypt(old, place) } });
    const { rows } = await download(id);
    expect(rows.filter((row) => row.startsWith('NM1*DN'))).toEqual([]);
    expect(rows).toContain('HI*ABK:N186');
  });

  describe('answers of the payer', () => {
    const answer = (id: string, claimIds: string[], change: object = {}, by = owner) =>
      by.post(path(`claims/batches/${id}/answers`)).send({
        claimIds,
        kind: 'PAID',
        answeredOn: '2026-02-10',
        ...change,
      });
    const fieldsOf = (body: unknown) =>
      z.object({ error: z.object({ fields: z.record(z.string(), z.string()) }) }).parse(body).error
        .fields;

    /** Two sent claims: 70.00 and 60.00. */
    async function sent(): Promise<{ id: string; claims: [string, string]; trips: string[] }> {
      await saveSetup().expect(200);
      const trips = [await charged(10), await charged(5)];
      const id = await batch('130.00');
      await step(id, '/sent', { isSent: true }).expect(204);
      const [first, second] = (await open(id)).claims;
      return { id, claims: [first?.id ?? '', second?.id ?? ''], trips };
    }

    it('shows open claims in the report of unpaid money', async () => {
      const unpaid = async () => {
        const url = path(`reports/unpaid?from=${PERIOD.from}&to=${PERIOD.to}`);
        const { columns, rows } = reportSchema.parse((await owner.get(url).expect(200)).body);
        return Object.fromEntries(columns.map(({ name }, index) => [name, rows[0]?.[index]]));
      };
      await saveSetup().expect(200);
      await charged(10);
      await charged(5);
      expect(await unpaid()).toMatchObject({ toBill: '130.00', owed: null });
      const id = await batch('130.00');
      expect(await unpaid()).toMatchObject({ toBill: '130.00', owed: null });
      await step(id, '/sent', { isSent: true }).expect(204);
      expect(await unpaid()).toMatchObject({ toBill: null, notDue: '130.00', owed: '130.00' });

      await api.client.claimBatch.update({
        where: { id },
        data: { sentAt: new Date(Date.now() - 45 * 86_400_000) },
      });
      const [first, second] = (await open(id)).claims.map((claim) => claim.id);
      await answer(id, [first ?? ''], { kind: 'REFUSED', note: 'CO-16' }).expect(204);
      expect(await unpaid()).toMatchObject({ late30: '60.00', refusedClaims: '70.00' });
      // Paid in part is closed, because an insurance often pays its own price.
      await answer(id, [second ?? ''], { amount: '40.00' }).expect(204);
      expect(await unpaid()).toMatchObject({ owed: null, refusedClaims: '70.00' });
    });

    it('adds up what the payer says, and takes back a wrong entry', async () => {
      const { id, claims } = await sent();
      expect((await list('WAITING')).total).toBe(1);
      expect((await list('REFUSED')).total).toBe(0);
      await answer(id, claims, { kind: 'ACCEPTED' }).expect(204);
      expect((await open(id)).batch).toMatchObject({ paid: '0.00', waiting: 2, refused: 0 });

      const [first, second] = claims;
      const paid = { amount: '40.50', payerNumber: 'ICN-1', reference: 'Check 7' };
      await answer(id, [first], paid).expect(204);
      await answer(id, [second], { kind: 'REFUSED', note: 'CO-16' }).expect(204);
      const opened = await open(id);
      expect(opened.batch).toMatchObject({ paid: '40.50', waiting: 0, refused: 1 });
      expect(opened.claims).toMatchObject([
        { answer: 'PAID', paid: '40.50', payerNumber: 'ICN-1' },
        { answer: 'REFUSED', paid: '0.00', payerNumber: null },
      ]);
      expect(opened.claims[0]?.answers).toMatchObject([
        { kind: 'ACCEPTED', amount: null },
        { kind: 'PAID', amount: '40.50', reference: 'Check 7', cancelReason: null },
      ]);
      expect((await list('WAITING')).total).toBe(0);
      expect((await list('REFUSED')).items).toEqual([opened.batch]);

      const tooMuch = await answer(id, [first], { amount: '29.51' }).expect(400);
      expect(fieldsOf(tooMuch.body)).toEqual({ amount: 'more_than_claim' });
      // Without an amount the rest is paid.
      await answer(id, [first]).expect(204);
      expect((await open(id)).batch.paid).toBe('70.00');
      expect(codeOf((await answer(id, [first]).expect(409)).body)).toBe('claim_step_not_allowed');

      const wrong = (await open(id)).claims[0]?.answers[1]?.id ?? '';
      await step(id, `/answers/${wrong}/cancel`, { reason: 'Other claim' }).expect(204);
      await step(id, `/answers/${wrong}/cancel`, { reason: 'Again' }).expect(409);
      expect((await open(id)).claims[0]).toMatchObject({ paid: '29.50', payerNumber: null });
    });

    it('puts a late entry at its day', async () => {
      const {
        id,
        claims: [first],
      } = await sent();
      await answer(id, [first], { kind: 'REFUSED', note: 'x' }).expect(204);
      await answer(id, [first], { answeredOn: '2026-02-01', amount: '70.00' }).expect(204);
      expect((await open(id)).claims[0]).toMatchObject({ answer: 'REFUSED', paid: '0.00' });
      await answer(id, [first], { answeredOn: '2026-02-11' }).expect(204);
      const refusal = (await open(id)).claims[0]?.answers.find(({ kind }) => kind === 'REFUSED');
      const refused = await step(id, `/answers/${refusal?.id}/cancel`, { reason: 'x' }).expect(409);
      expect(codeOf(refused.body)).toBe('claim_answer_needed');
    });

    it('refuses answers that cannot be right', async () => {
      const { id, claims } = await sent();
      const [first] = claims;
      for (const [claimIds, change, field] of [
        [[first], { kind: 'REFUSED' }, 'note'],
        [[first], { kind: 'ACCEPTED', amount: '5.00' }, 'amount'],
        [[first], { amount: '0' }, 'amount'],
        [[first], { answeredOn: '2099-01-01' }, 'answeredOn'],
        [claims, { amount: '5.00' }, 'amount'],
        [claims, { payerNumber: 'ICN' }, 'payerNumber'],
      ] as const) {
        const refused = await answer(id, [...claimIds], change).expect(400);
        expect(Object.keys(fieldsOf(refused.body))).toEqual([field]);
      }
      await answer(id, [FOREIGN_ID]).expect(409);
      await answer(id, [first]).expect(204);
      expect(codeOf((await step(id, '/sent', { isSent: false }).expect(409)).body)).toBe(
        'claim_has_answers',
      );
      for (const rest of ['/cancel', `/claims/${first}/cancel`]) {
        expect(codeOf((await step(id, rest, { reason: 'x' }).expect(409)).body)).toBe('claim_paid');
      }

      const reader = await employee(['claims:view']);
      await answer(id, [first], {}, reader).expect(403);
      const other = await api.createCompany(`claims-answers-${companyNumber}`);
      const stranger = await api.join(other.token);
      await stranger
        .post(path(`claims/batches/${id}/answers`, other.companyId))
        .send({ claimIds: [first], kind: 'PAID', answeredOn: '2026-02-10' })
        .expect(404);

      await charged(1, { serviceDate: '2026-01-25' });
      const waiting = await batch('52.00');
      const [unsent] = (await open(waiting)).claims;
      const early = await answer(waiting, [unsent?.id ?? '']).expect(409);
      expect(codeOf(early.body)).toBe('claim_not_sent');
    });

    it('is not paid twice when two people save the same payment', async () => {
      const {
        id,
        claims: [first],
      } = await sent();
      const answers = await Promise.all([answer(id, [first]), answer(id, [first])]);
      expect(answers.map(({ status }) => status).sort()).toEqual([204, 409]);
      expect((await open(id)).claims[0]?.paid).toBe('70.00');
    });

    it('replaces a claim that the payer already has', async () => {
      const {
        id,
        claims: [first],
        trips: [trip = ''],
      } = await sent();
      const correction = () => step(id, `/claims/${first}/correct`, { reason: 'Wrong miles' });
      expect(codeOf((await correction().expect(409)).body)).toBe('claim_no_payer_number');
      await answer(id, [first], { amount: '40.00', payerNumber: 'ICN-1' }).expect(204);
      await correction().expect(204);
      await correction().expect(409);
      expect((await open(id)).claims[0]).toMatchObject({ isCorrected: true, correctedBy: null });
      expect((await open(id)).batch).toMatchObject({ claims: 1, paid: '0.00' });

      await putCharge(trip, 12).expect(204);
      const next = await batch('74.00');
      const { rows } = await download(next);
      expect(rows).toEqual(
        expect.arrayContaining(['CLM*C000003*74***41:B:7*Y*A*Y*Y', 'REF*F8*ICN-1']),
      );
      expect((await open(next)).claims[0]).toMatchObject({
        corrects: { number: 'C000001', batchId: id },
      });
      expect((await open(id)).claims[0]).toMatchObject({
        correctedBy: { number: 'C000003', batchId: next },
      });

      // The payer still has the first claim when the correction never left the house.
      await step(next, '/cancel', { reason: 'Again' }).expect(204);
      const again = await batch('74.00');
      expect((await download(again)).rows).toContain('REF*F8*ICN-1');
    });

    const answerFile = (claims: readonly string[], payment = '0', npi = SETUP.npi) => {
      const rows = [
        'ST*835*0001',
        `BPR*I*${payment}*C*ACH************20260210`,
        'TRN*1*EFT-7*1',
        'N1*PR*GOLDEN PLAN',
        `N1*PE*SUN RIDES*XX*${npi}`,
        ...claims,
      ];
      return [
        'ISA*00*          *00*          *ZZ*PLAN           *ZZ*SUN01          *260210*1200*^*00501*000000001*0*P*:',
        'GS*HP*PLAN*SUN01*20260210*1200*1*X*005010X221A1',
        ...rows,
        `SE*${rows.length + 1}*0001`,
        'GE*1*1',
        'IEA*1*000000001',
        '',
      ].join('~\n');
    };
    const send = (content: string, save = false, by = owner) =>
      by.post(path('claims/answer-file')).send({ content, save });
    const read = async (content: string, save = false) => {
      const { saved, payments } = answerFileResultSchema.parse(
        (await send(content, save).expect(200)).body,
      );
      return { saved, states: payments[0]?.lines.map(({ state }) => state), payments };
    };

    describe('cancelling at the payer', () => {
      const voidClaims = (id: string, claimIds: string[], by = owner) =>
        by.post(path(`claims/batches/${id}/void`)).send({ claimIds, reason: 'Wrong payer' });
      const cancellation = async (id: string, claimIds: string[]) => {
        const response = await voidClaims(id, claimIds);
        expect(response.status, JSON.stringify(response.body)).toBe(201);
        return z.object({ id: z.string() }).parse(response.body).id;
      };
      const paid = { amount: '70.00', payerNumber: 'ICN-1', reference: 'EFT-1' };

      it('sends the same claim again with another code, and then frees the trips', async () => {
        const {
          id,
          claims: [first],
          trips: [trip = ''],
        } = await sent();
        await answer(id, [first], paid).expect(204);
        const before = (await download(id)).rows;

        const next = await cancellation(id, [first]);
        const { name, rows } = await download(next);
        expect(name).toBe('CANCEL-837P-000002.txt');
        expect(rows).toEqual(
          expect.arrayContaining(['CLM*C000003*70***41:B:8*Y*A*Y*Y', 'REF*F8*ICN-1']),
        );
        // Everything else about the passenger and the trip is the same.
        const content = (all: string[]) =>
          all.filter((row) => /^(NM1|N3|N4|DMG|REF\*G1|HI|SV1|DTP)/.test(row));
        expect(content(before)).toEqual(expect.arrayContaining(content(rows)));

        const opened = await open(next);
        expect(opened.batch).toMatchObject({ isVoid: true, state: 'READY', total: '70.00' });
        const [claim] = opened.claims;
        expect(claim?.corrects).toEqual({ number: 'C000001', batchId: id, isVoid: false });
        expect((await open(id)).batch).toMatchObject({ claims: 1, paid: '0.00' });
        expect((await open(id)).claims[0]).toMatchObject({
          cancelReason: 'Wrong payer',
          isCorrected: false,
          correctedBy: { number: 'C000003', batchId: next, isVoid: true },
        });
        // The payer does not know it yet.
        expect(await preview()).toMatchObject({ claims: 0, notReady: 0 });
        expect((await chargeOf(trip)).claim).toMatchObject({ number: 'C000001' });

        await step(next, '/cancel', { reason: 'Right after all' }).expect(204);
        expect((await open(id)).batch).toMatchObject({ claims: 2, paid: '70.00' });

        const again = await cancellation(id, [first]);
        await step(again, '/sent', { isSent: true }).expect(204);
        expect((await open(id)).claims[0]).toMatchObject({ isCorrected: true, paid: '70.00' });
        expect((await chargeOf(trip)).claim).toBeNull();
        expect(await preview()).toMatchObject({ claims: 1, total: '70.00' });
        expect((await list('WAITING')).items.map((batch) => batch.id)).toEqual([again, id]);

        // The old claim is gone at the payer, so the next one is a normal claim.
        const fresh = await batch('70.00');
        expect((await download(fresh)).rows).toContain('CLM*C000005*70***41:B:1*Y*A*Y*Y');
        const late = await step(again, '/sent', { isSent: false }).expect(409);
        expect(codeOf(late.body)).toBe('claim_trips_billed');
      });

      it('is done when the payer confirms it, by hand or with its file', async () => {
        const { id, claims } = await sent();
        const [first, second] = claims;
        await answer(id, [first], paid).expect(204);
        await answer(id, [second], { kind: 'ACCEPTED', payerNumber: 'ICN-2' }).expect(204);
        const next = await cancellation(id, claims);
        await step(next, '/sent', { isSent: true }).expect(204);
        const [one, two] = (await open(next)).claims;

        await answer(next, [two?.id ?? '']).expect(409);
        await answer(next, [two?.id ?? ''], { kind: 'ACCEPTED' }).expect(204);
        expect((await open(next)).batch).toMatchObject({ waiting: 1, paid: '0.00' });

        const content = answerFile(['CLP*C000001*22*-70*-70**MC*ICN-1'], '-70');
        expect(await read(content, true)).toMatchObject({ saved: 1, states: ['NEW'] });
        expect((await read(content)).states).toEqual(['KNOWN']);
        const opened = await open(next);
        expect(opened.batch).toMatchObject({ waiting: 0, refused: 0 });
        expect(opened.claims[0]).toMatchObject({ answer: 'ACCEPTED', payerNumber: 'ICN-1' });
        expect((await list('WAITING')).total).toBe(0);

        const done = await step(next, `/claims/${one?.id}/cancel`, { reason: 'x' }).expect(409);
        expect(codeOf(done.body)).toBe('claim_void_done');
      });

      it('can be tried again when the payer did not cancel the claim', async () => {
        const {
          id,
          claims: [first],
          trips: [trip = ''],
        } = await sent();
        await answer(id, [first], paid).expect(204);
        const next = await cancellation(id, [first]);
        await step(next, '/sent', { isSent: true }).expect(204);
        const asked = (await open(next)).claims[0]?.id ?? '';
        await answer(next, [asked], { kind: 'REFUSED', note: 'Too late' }).expect(204);
        await voidClaims(id, [first]).expect(409);
        await step(next, '/cancel', { reason: 'Refused' }).expect(204);

        // The payer still has the claim, so the next one replaces it.
        expect((await open(id)).claims[0]).toMatchObject({ isCorrected: true, correctedBy: null });
        const replacement = await batch('70.00');
        expect((await download(replacement)).rows).toContain('REF*F8*ICN-1');
        await step(replacement, '/cancel', { reason: 'x' }).expect(204);

        const again = await cancellation(id, [first]);
        // Until it is sent, a new claim would be refused as a duplicate.
        expect(await preview()).toMatchObject({
          claims: 0,
          notReadyTrips: [{ tripId: trip, problems: ['cancellation'] }],
        });
        await step(again, '/sent', { isSent: true }).expect(204);
        expect(await preview()).toMatchObject({ claims: 1, notReady: 0 });
      });

      it('follows a claim that was replaced before', async () => {
        const {
          id,
          claims: [first],
        } = await sent();
        await answer(id, [first], paid).expect(204);
        await step(id, `/claims/${first}/correct`, { reason: 'x' }).expect(204);
        const replacement = await batch('70.00');
        await step(replacement, '/sent', { isSent: true }).expect(204);
        const second = (await open(replacement)).claims[0]?.id ?? '';
        await answer(replacement, [second], { ...paid, payerNumber: 'ICN-9' }).expect(204);
        const next = await cancellation(replacement, [second]);
        expect((await download(next)).rows).toContain('REF*F8*ICN-9');
        // The payer has only the second claim, so nothing is left to do for the first one.
        const replaced = { correctedBy: { number: 'C000003' } };
        expect((await open(id)).claims[0]).toMatchObject(replaced);
        await voidClaims(id, [first]).expect(409);
        await step(next, '/sent', { isSent: true }).expect(204);
        expect((await open(id)).claims[0]).toMatchObject(replaced);
      });

      it('refuses what a payer would refuse', async () => {
        const { id, claims } = await sent();
        const [first, second] = claims;
        const codeFor = async (batchId: string, ids: string[]) =>
          codeOf((await voidClaims(batchId, ids).expect(409)).body);
        expect(await codeFor(id, [first])).toBe('claim_no_payer_number');
        await answer(id, [first], paid).expect(204);
        const refusal = { kind: 'REFUSED', note: 'CO-197', payerNumber: 'ICN-2' };
        await answer(id, [second], refusal).expect(204);
        expect(await codeFor(id, claims)).toBe('claim_refused');
        expect(await codeFor(id, [first, FOREIGN_ID])).toBe('claim_step_not_allowed');
        await voidClaims(id, [first], await employee(['claims:view'])).expect(403);

        await changePayer({ claimType: 'CLAIM_MEDICARE' });
        expect((await open(id)).takesChanges).toBe(false);
        expect(await codeFor(id, [first])).toBe('claim_medicare');
        const correction = await step(id, `/claims/${first}/correct`, { reason: 'x' }).expect(409);
        expect(codeOf(correction.body)).toBe('claim_medicare');
        await changePayer({});

        const both = await Promise.all([voidClaims(id, [first]), voidClaims(id, [first])]);
        expect(both.map(({ status }) => status).sort()).toEqual([201, 409]);
        const next = (await list()).items[0]?.id ?? '';
        expect(await codeFor(next, [(await open(next)).claims[0]?.id ?? ''])).toBe(
          'claim_not_sent',
        );
        await step(next, '/sent', { isSent: true }).expect(204);
        const [asked] = (await open(next)).claims;
        await answer(next, [asked?.id ?? ''], { kind: 'ACCEPTED', payerNumber: 'X' }).expect(204);
        expect(await codeFor(next, [asked?.id ?? ''])).toBe('claim_step_not_allowed');
        await step(next, `/claims/${asked?.id}/correct`, { reason: 'x' }).expect(409);
      });
    });

    describe('from a file', () => {
      it('shows what changes, then saves it once', async () => {
        const { id } = await sent();
        const content = answerFile(
          [
            'CLP*C000001*1*70*55.5**MC*ICN-1',
            'NM1*QC*1*STONE*ROSE',
            'CAS*CO*45*14.5',
            'CLP*C000002*1*60*0**MC*ICN-2',
            'CAS*CO*197*60',
            'CLP*OLD-9*1*80*80**MC*ICN-3',
          ],
          '135.5',
        );
        const checked = await read(content);
        expect(checked).toMatchObject({ saved: 0, states: ['NEW', 'NEW', 'NOT_FOUND'] });
        expect(checked.payments).toMatchObject([
          {
            payerName: 'GOLDEN PLAN',
            reference: 'EFT-7',
            amount: '135.50',
            isBalanced: true,
            isOurs: true,
            lines: [
              { number: 'C000001', batchId: id, patient: 'ROSE STONE', kind: 'PAID' },
              { number: 'C000002', batchId: id, kind: 'REFUSED', note: 'CO-197 60.00' },
              { number: 'OLD-9', batchId: null, paid: '80.00' },
            ],
          },
        ]);
        expect((await open(id)).batch).toMatchObject({ paid: '0.00', waiting: 2 });

        const both = await Promise.all([read(content, true), read(content, true)]);
        expect(both.map(({ saved }) => saved).sort()).toEqual([0, 2]);
        expect((await read(content)).states).toEqual(['KNOWN', 'KNOWN', 'NOT_FOUND']);
        const opened = await open(id);
        expect(opened.batch).toMatchObject({ paid: '55.50', waiting: 0, refused: 1 });
        expect(opened.claims).toMatchObject([
          {
            answer: 'PAID',
            payerNumber: 'ICN-1',
            answers: [
              {
                answeredOn: '2026-02-10',
                amount: '55.50',
                reference: 'EFT-7',
                note: 'CO-45 14.50',
              },
            ],
          },
          { answer: 'REFUSED', payerNumber: 'ICN-2', answers: [{ note: 'CO-197 60.00' }] },
        ]);
      });

      it('takes a payment back and pays again on the same day, in this order', async () => {
        const {
          id,
          claims: [first],
        } = await sent();
        await answer(id, [first], { amount: '70.00', payerNumber: 'ICN-1' }).expect(204);
        const content = answerFile(
          ['CLP*C000001*22*-70*-70**MC*ICN-1', 'CLP*C000001*1*70*60**MC*ICN-5'],
          '-10',
        );
        expect(await read(content, true)).toMatchObject({ saved: 2, states: ['NEW', 'NEW'] });
        const [claim] = (await open(id)).claims;
        expect(claim).toMatchObject({ answer: 'PAID', paid: '60.00', payerNumber: 'ICN-5' });
        expect(claim?.answers.map(({ kind }) => kind)).toEqual(['PAID', 'REFUSED', 'PAID']);
        // Without the reversal the two payments would be too much.
        const reversed = claim?.answers[1]?.id ?? '';
        await step(id, `/answers/${reversed}/cancel`, { reason: 'x' }).expect(409);
      });

      it('changes nothing for other companies, tests, unsent and cancelled claims', async () => {
        const { id, claims } = await sent();
        const rows = ['CLP*C000001*1*70*70**MC*ICN-1', 'CLP*C000003*1*52*52**MC*ICN-3'];
        await charged(1, { serviceDate: '2026-01-25' });
        const waiting = await batch('52.00');
        const other = await read(answerFile(rows, '122', '1111111112'), true);
        expect(other).toMatchObject({ saved: 0, states: ['OTHER_COMPANY', 'OTHER_COMPANY'] });
        expect(other.payments[0]).toMatchObject({ isOurs: false, lines: [{ batchId: null }, {}] });

        await step(id, `/claims/${claims[0]}/cancel`, { reason: 'x' }).expect(204);
        expect(await read(answerFile(rows, '122'), true)).toMatchObject({
          saved: 0,
          states: ['CANCELLED', 'NOT_SENT'],
        });
        expect((await open(waiting)).batch.paid).toBe('0.00');

        // The numbers of claims are the same in every company.
        const { token } = await api.createCompany(`claims-file-${companyNumber}`);
        const stranger = await api.join(token);
        await stranger
          .post(path('claims/answer-file'))
          .send({ content: answerFile(rows), save: true })
          .expect(404);
      });

      it('refuses other files, and people without the right', async () => {
        const good = answerFile(['CLP*C000001*1*70*70']);
        for (const [content, problem] of [
          ['Claim;Paid', 'not_an_answer_file'],
          [good.slice(0, -60), 'damaged_file'],
          [answerFile(Array.from({ length: 5001 }, () => 'CLP*C000001*1*70*0')), 'too_many_claims'],
        ] as const) {
          const refused = await send(content).expect(400);
          expect(fieldsOf(refused.body)).toEqual({ content: problem });
        }
        await send('x'.repeat(5 * 1024 * 1024)).expect(413);
        await send(good, false, await employee(['claims:view'])).expect(403);
      });

      it('saves a large file at once', async () => {
        await saveSetup().expect(200);
        const rows = Array.from({ length: 5000 }, (_, index) => `CLP*X${index}*1*70*70**MC*ICN`);
        const { states } = await read(answerFile(rows, '350000'), true);
        expect(states).toHaveLength(5000);
      });
    });

    it('replaces a claim only with all its trips', async () => {
      await saveSetup().expect(200);
      await changePayer({ claimPerDay: true });
      const there = await charged(10);
      const back = await charged(10, { pickupTime: '13:00', dropoffTime: '13:40' });
      const id = await batch('140.00');
      await step(id, '/sent', { isSent: true }).expect(204);
      const claimId = (await open(id)).claims[0]?.id ?? '';
      const refusal = { kind: 'REFUSED', note: 'x', payerNumber: 'ICN-9' };
      await answer(id, [claimId], refusal).expect(204);
      await step(id, `/claims/${claimId}/correct`, { reason: 'x' }).expect(204);

      // Also when the payer has separate claims by now.
      await changePayer({ claimPerDay: false });
      expect((await correct(back)).status).toBeLessThan(300);
      expect(await preview()).toMatchObject({
        claims: 0,
        notReadyTrips: [
          { tripId: there, problems: ['correction'] },
          { tripId: back, problems: ['price_check'] },
        ],
      });
      await putCharge(back, 10).expect(204);
      expect(await preview()).toMatchObject({ claims: 1, trips: 2, notReady: 0 });
    });
  });

  it('asks for a new check after a correction', async () => {
    await saveSetup().expect(200);
    const tripId = await charged(10);
    expect((await correct(tripId)).status).toBeLessThan(300);
    expect(await preview()).toMatchObject({
      claims: 0,
      notReadyTrips: [{ tripId, problems: ['price_check'] }],
    });
  });

  it('bills nothing with a test file', async () => {
    await saveSetup({ isTest: true }).expect(200);
    const tripId = await charged(10);
    const id = await batch('70.00', { isTest: true });
    const { name, rows } = await download(id);
    expect(name).toBe('TEST-837P-000001.txt');
    expect(rows[0]).toMatch(/\*T\*:$/);
    expect((await open(id)).batch.state).toBe('TEST');
    expect((await chargeOf(tripId)).claim).toBeNull();
    expect(await preview()).toMatchObject({ claims: 1 });
    for (const [rest, body] of [
      ['/sent', { isSent: true }],
      ['/cancel', { reason: 'x' }],
    ] as const) {
      expect(codeOf((await step(id, rest, body).expect(409)).body)).toBe('claim_step_not_allowed');
    }
  });

  it('marks a file as sent, and cancels wrong claims so their trips can be billed again', async () => {
    await saveSetup().expect(200);
    const first = await charged(10);
    await charged(5);
    const id = await batch('130.00');
    await step(id, '/sent', { isSent: true }).expect(204);
    await step(id, '/sent', { isSent: true }).expect(409);
    expect((await list('SENT')).total).toBe(1);
    expect((await list('READY')).total).toBe(0);
    await step(id, '/sent', { isSent: false }).expect(204);

    const claimId = (await open(id)).claims[0]?.id ?? '';
    await step(id, `/claims/${claimId}/cancel`, { reason: 'Wrong miles' }).expect(204);
    await step(id, `/claims/${claimId}/cancel`, { reason: 'Again' }).expect(409);
    const { batch: after, claims } = await open(id);
    expect(after).toMatchObject({ state: 'READY', claims: 1, trips: 1, total: '60.00' });
    expect(claims[0]).toMatchObject({ memberName: 'Rose Stone', cancelReason: 'Wrong miles' });
    const { rows } = await download(id);
    expect(rows.filter((row) => row.startsWith('CLM'))).toEqual([
      'CLM*C000002*60***41:B:1*Y*A*Y*Y',
    ]);

    await putCharge(first, 12).expect(204);
    const next = await batch('74.00');
    expect((await open(next)).claims[0]?.number).toBe('C000003');

    await step(id, '/cancel', { reason: 'Wrong payer' }).expect(204);
    expect((await open(id)).batch).toMatchObject({ state: 'CANCELLED', claims: 0, total: '0.00' });
    expect((await list('CANCELLED')).total).toBe(1);
    await owner.get(path(`claims/batches/${id}/file`)).expect(409);
  });

  it('fills in the paper forms without cancelled claims', async () => {
    await saveSetup().expect(200);
    await changePayer({ claimAddresses: true });
    await charged(10);
    await charged(5);
    const id = await batch('130.00');
    const formsOf = async (batchId: string, query = '') =>
      claimFormsSchema.parse(
        (await owner.get(path(`claims/batches/${batchId}/forms${query}`)).expect(200)).body,
      );

    const all = await formsOf(id);
    expect(all).toMatchObject({ number: 1, payerName: 'Golden Plan', total: 2, pageSize: 50 });
    expect(all.notes).toEqual(['payer_address']);
    expect(all.forms.map(({ claimNumber }) => claimNumber)).toEqual(['C000001', 'C000002']);
    expect(all.forms[0]?.marks).toEqual(
      expect.arrayContaining([
        { box: '2', line: 12, column: 1, text: 'STONE, ROSE' },
        { box: '21', line: 40, column: 3, text: 'N186' },
        {
          box: '24',
          line: 45,
          column: 3,
          text: expect.stringContaining('FROM 1 MAIN ST 91204') as string,
        },
        { box: '28', line: 58, column: 51, text: '     7000' },
      ]),
    );
    expect((await formsOf(id, '?page=2')).forms).toEqual([]);
    expect(
      await api.client.auditEvent.count({ where: { companyId, entityType: 'claim_forms' } }),
    ).toBe(2);

    // The address of the payer can be added later, because it only tells where the paper goes.
    await changePayer({ mailingAddress: 'PO Box 15\nSacramento, CA 95814', name: 'New name' });
    const claimId = (await open(id)).claims[0]?.id ?? '';
    await step(id, `/claims/${claimId}/cancel`, { reason: 'Wrong' }).expect(204);
    const { notes, forms, payerName } = await formsOf(id);
    expect([notes, payerName, forms.length]).toEqual([[], 'Golden Plan', 1]);
    expect(forms[0]?.marks.filter(({ box }) => box === '').map(({ text }) => text)).toEqual([
      'GOLDEN PLAN',
      'PO BOX 15',
      'SACRAMENTO CA 95814',
    ]);

    await step(id, '/cancel', { reason: 'Wrong' }).expect(204);
    await owner.get(path(`claims/batches/${id}/forms`)).expect(409);
    await saveSetup({ isTest: true }).expect(200);
    const test = await batch('130.00', { isTest: true });
    const refused = await owner.get(path(`claims/batches/${test}/forms`)).expect(409);
    expect(codeOf(refused.body)).toBe('claim_forms_test');
  });

  it('bills a trip only once when two people do it at the same time', async () => {
    await saveSetup().expect(200);
    await charged(10);
    const answers = await Promise.all([
      create('70.00'),
      create('70.00'),
      owner.post(path('invoices')).send({ ...PERIOD, payerId: ids.payer, termDays: 30 }),
    ]);
    expect(answers.map(({ status }) => status).sort()).toEqual([201, 409, 409]);
  });

  it('is only for people with the right, and only in their own company', async () => {
    await saveSetup().expect(200);
    await charged(10);
    const id = await batch('70.00');

    const reader = await employee(['claims:view']);
    await reader.get(path(`claims/batches/${id}`)).expect(200);
    await reader.get(path(`claims/batches/${id}/file`)).expect(403);
    await reader.get(path(`claims/batches/${id}/forms`)).expect(403);
    await saveSetup({}, reader).expect(403);
    await create('70.00', {}, reader).expect(403);
    const biller = await employee(['invoices:edit']);
    await biller.get(path('claims/batches')).expect(403);
    await biller.get(path('claims/setup')).expect(403);

    const other = await api.createCompany(`claims-other-${companyNumber}`);
    const stranger = await api.join(other.token);
    await stranger.get(path(`claims/batches/${id}`)).expect(404);
    await stranger.get(path(`claims/batches/${id}`, other.companyId)).expect(404);
    await stranger.get(path(`claims/batches/${id}/forms`, other.companyId)).expect(404);
    await stranger
      .post(path(`claims/batches/${id}/cancel`, other.companyId))
      .send({ reason: 'x' })
      .expect(404);
    await stranger
      .get(
        path(
          `claims/preview?payerId=${ids.payer}&from=${PERIOD.from}&to=${PERIOD.to}`,
          other.companyId,
        ),
      )
      .expect(400);
    await owner.get(path(`claims/batches/${FOREIGN_ID}`)).expect(404);
  });
});
