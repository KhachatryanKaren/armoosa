import {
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
  tripSchema,
  type RecordKind,
} from '@armoosa/contracts';
import type { Permission } from '@armoosa/domain';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { decrypt, encrypt } from '../common/encryption.js';
import { EXACT_RATES, NO_CLAIMS, startTestApi, type Browser, type TestApi } from '../testing.js';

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

  it('opens files that were saved before the doctor was added', async () => {
    await saveSetup().expect(200);
    await charged(10);
    const id = await batch('70.00');
    const { content } = await api.client.claimBatch.findUniqueOrThrow({ where: { id } });
    const place = `${companyId}:claim_batch:content`;
    const old = decrypt(content, place).replace('"referrer":null,', '');
    expect(old).not.toContain('referrer');
    await api.client.claimBatch.update({ where: { id }, data: { content: encrypt(old, place) } });
    const { rows } = await download(id);
    expect(rows.filter((row) => row.startsWith('NM1*DN'))).toEqual([]);
    expect(rows).toContain('HI*ABK:N186');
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
