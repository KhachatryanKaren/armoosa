import {
  createdInvitationSchema,
  createdInvoicesSchema,
  invoicePageSchema,
  invoicePreviewSchema,
  openedChargeSchema,
  openedInvoiceSchema,
  openedTripSchema,
  recordSchema,
  tripSchema,
  type RecordKind,
} from '@armoosa/contracts';
import type { Permission } from '@armoosa/domain';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { EXACT_RATES, NO_CLAIMS, startTestApi, type Browser, type TestApi } from '../testing.js';

const DAY = '2026-01-20';
const PERIOD = { from: '2026-01-01', to: '2026-01-31' };
const FOREIGN_ID = '01900000-0000-7000-8000-000000000000';

describe('invoices', () => {
  let api: TestApi;
  let owner: Browser;
  let companyId: string;
  let companyNumber = 0;
  let ids: Record<'member' | 'level' | 'rate' | 'payer', string>;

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
      mailingAddress: '5 Plan Plaza\nSacramento, CA 95814',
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

  /** A completed trip of the past. It costs 50.00 and 2.00 for every mile. */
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

  const INPUT = { ...PERIOD, termDays: 30 };
  const create = (change: object = {}, by = owner) =>
    by.post(path('invoices')).send({ ...INPUT, payerId: ids.payer, ...change });
  const drafts = async (change: object = {}): Promise<string[]> =>
    createdInvoicesSchema.parse((await create(change).expect(201)).body).ids;
  const draft = async (change: object = {}): Promise<string> => {
    const [id, ...others] = await drafts(change);
    expect(others).toEqual([]);
    return id ?? expect.fail('no invoice');
  };
  const open = async (id: string) =>
    openedInvoiceSchema.parse((await owner.get(path(`invoices/${id}`)).expect(200)).body);
  const list = async (state = 'ALL') =>
    invoicePageSchema.parse((await owner.get(path(`invoices?state=${state}`)).expect(200)).body);
  const issue = (id: string, expectedTotal: string) =>
    owner.post(path(`invoices/${id}/issue`)).send({ expectedTotal });
  const makeVoid = (id: string) => owner.post(path(`invoices/${id}/void`)).send({ reason: 'x' });
  const pay = (id: string, amount: string, change: object = {}) =>
    owner
      .post(path(`invoices/${id}/payments`))
      .send({ paidOn: DAY, amount, method: 'CHECK', reference: '1001', ...change });

  const codeOf = (body: unknown) =>
    z.object({ error: z.object({ code: z.string() }) }).parse(body).error.code;

  async function correct(tripId: string, change: object = {}) {
    const { input, version, done } = openedTripSchema.parse(
      (await owner.get(path(`trips/${tripId}`))).body,
    );
    return owner.post(path(`trips/${tripId}/correct-details`)).send({
      ...input,
      version,
      reason: 'x',
      driverId: done.driverId,
      pickedUpAt: `${DAY}T09:00`,
      droppedOffAt: `${DAY}T10:30`,
      ...change,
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
    const company = await api.createCompany(`invoices-${companyNumber}`);
    companyId = company.companyId;
    owner = await api.join(company.token);
    ids = { member: '', level: '', rate: '', payer: '' };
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
    ids.rate = await add('rateSchedules', {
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
    ids.payer = await payer('Golden Plan');
    ids.member = await add('members', {
      firstName: 'Rose',
      lastName: 'Stone',
      memberNumber: 'M-77',
      sex: 'UNKNOWN',
      requiresAttendant: false,
      escorts: 0,
      careAttendants: 0,
      status: 'ACTIVE',
    });
  });

  describe('private clients', () => {
    const PRIVATE = { type: 'PRIVATE_PAY', mailingAddress: null };
    let clients: string;
    let second: string;

    beforeEach(async () => {
      clients = await payer('Private clients', PRIVATE);
      second = await add('members', {
        firstName: 'James',
        lastName: 'Abel',
        street: '18 S Lake Ave',
        unit: '12',
        city: 'Pasadena',
        state: 'CA',
        zip: '91101',
        sex: 'UNKNOWN',
        requiresAttendant: false,
        escorts: 0,
        careAttendants: 0,
        status: 'ACTIVE',
      });
      await charged(10, { payerId: clients });
      await charged(5, { payerId: clients });
      await charged(1, { payerId: clients, memberId: second });
    });

    it('never see the trips of each other', async () => {
      const query = new URLSearchParams({ payerId: clients, ...PERIOD }).toString();
      const preview = await owner.get(path(`invoices/preview?${query}`)).expect(200);
      expect(invoicePreviewSchema.parse(preview.body)).toEqual({
        trips: 3,
        total: '182.00',
        notReady: 0,
        passengers: [
          { memberId: second, name: 'James Abel', trips: 1, total: '52.00' },
          { memberId: ids.member, name: 'Rose Stone', trips: 2, total: '130.00' },
        ],
      });

      const created = await Promise.all((await drafts({ payerId: clients })).map(open));
      expect(created).toHaveLength(2);
      for (const { invoice, document } of created) {
        expect(document.payer.name).toBe(invoice.memberName);
        expect(document.items.map(({ memberName }) => memberName)).toEqual(
          Array(invoice.trips).fill(invoice.memberName),
        );
      }
      const james = created.find(({ invoice }) => invoice.memberName === 'James Abel');
      expect(james?.document.payer).toEqual({
        name: 'James Abel',
        address: '18 S Lake Ave, #12\nPasadena, CA 91101',
        contact: null,
      });
      expect((await list()).items.map(({ memberName }) => memberName).sort()).toEqual([
        'James Abel',
        'Rose Stone',
      ]);

      // The name stays on the paper when it is issued.
      await issue(james?.invoice.id ?? '', '52.00').expect(204);
      expect((await open(james?.invoice.id ?? '')).document.payer.name).toBe('James Abel');
    });

    it('can be billed one by one', async () => {
      const { invoice } = await open(await draft({ payerId: clients, memberId: second }));
      expect(invoice).toMatchObject({ memberName: 'James Abel', trips: 1, total: '52.00' });
      const rest = await open(await draft({ payerId: clients }));
      expect(rest.invoice).toMatchObject({ memberName: 'Rose Stone', trips: 2 });
      expect(codeOf((await create({ payerId: clients }).expect(409)).body)).toBe('invoice_empty');
    });

    it('can be one family that pays together', async () => {
      const family = await payer('The Abel family', { ...PRIVATE, mailingAddress: '1 Elm St' });
      await charged(1, { payerId: family });
      await charged(1, { payerId: family, memberId: second });
      const { invoice, document } = await open(await draft({ payerId: family }));
      expect(invoice).toMatchObject({ memberName: null, trips: 2 });
      expect(document.payer).toMatchObject({ name: 'The Abel family', address: '1 Elm St' });
    });
  });

  it('bills the priced trips of one payer and one period', async () => {
    const other = await payer('Other Plan');
    const first = await charged(10);
    const second = await charged(5.25, { pickupTime: '08:00' });
    await charged(1, { serviceDate: '2026-02-01' });
    await charged(1, { payerId: other });
    await finished();

    const preview = await owner
      .get(path(`invoices/preview?payerId=${ids.payer}&from=${PERIOD.from}&to=${PERIOD.to}`))
      .expect(200);
    expect(invoicePreviewSchema.parse(preview.body)).toEqual({
      trips: 2,
      total: '130.50',
      notReady: 1,
      passengers: [],
    });

    const id = await draft({ note: 'Thank you' });
    const { invoice, document, note } = await open(id);
    expect(invoice).toMatchObject({
      number: null,
      state: 'DRAFT',
      trips: 2,
      total: '130.50',
      balance: '130.50',
      dueOn: null,
    });
    expect(note).toBe('Thank you');
    expect(document.items.map(({ tripId }) => tripId)).toEqual([second, first]);
    expect(document.items[0]).toMatchObject({
      memberName: 'Rose Stone',
      memberNumber: 'M-77',
      from: '1 Main St, Glendale',
      amount: '60.50',
      lines: [{ type: 'BASE' }, { type: 'LOADED_MILES', units: '5.25', amount: '10.50' }],
    });
    expect((await list()).items).toMatchObject([{ id, trips: 2, total: '130.50' }]);
    // The same trips cannot be billed twice.
    expect(codeOf((await create().expect(409)).body)).toBe('invoice_empty');
    expect((await list()).total).toBe(1);
    expect(
      await api.client.auditEvent.count({
        where: { companyId, entityType: 'invoice', entityId: id, action: 'READ' },
      }),
    ).toBe(1);
  });

  it('changes a draft: a trip can leave it, and deleting it frees the others', async () => {
    const first = await charged(10);
    const second = await charged(20);
    const id = await draft();
    await owner.delete(path(`invoices/${id}/trips/${first}`)).expect(204);
    await owner.delete(path(`invoices/${id}/trips/${first}`)).expect(404);
    expect((await open(id)).invoice).toMatchObject({ trips: 1, total: '90.00' });

    await putCharge(second, 30).expect(204);
    expect((await open(id)).invoice.total).toBe('110.00');

    await owner.delete(path(`invoices/${id}`)).expect(204);
    await owner.get(path(`invoices/${id}`)).expect(404);
    expect((await open(await draft())).invoice).toMatchObject({ trips: 2, total: '180.00' });
  });

  it('gives a number when it is issued, and then never changes', async () => {
    const settings = (await owner.get(path('settings')).expect(200)).body as object;
    await owner
      .put(path('settings'))
      .send({ ...settings, billingAddress: '9 Depot Rd', taxId: '12-3456789' })
      .expect(200);
    await charged(10);
    const id = await draft();
    expect(codeOf((await issue(id, '1.00').expect(409)).body)).toBe('invoice_changed');
    await issue(id, '70.00').expect(204);
    expect(codeOf((await issue(id, '70.00').expect(409)).body)).toBe('invoice_step_not_allowed');

    const issued = await open(id);
    expect(issued.invoice.number).toMatch(/^INV-\d{4}-0001$/);
    expect(issued.invoice).toMatchObject({ state: 'OPEN', trips: 1, total: '70.00' });
    const { issuedOn, dueOn } = issued.invoice;
    expect(Date.parse(dueOn ?? '') - Date.parse(issuedOn ?? '')).toBe(30 * 86_400_000);
    expect(issued.document).toMatchObject({
      company: { address: '9 Depot Rd', taxId: '12-3456789' },
      payer: { name: 'Golden Plan', address: '5 Plan Plaza\nSacramento, CA 95814' },
    });

    await owner
      .put(path('settings'))
      .send({ ...settings, billingAddress: 'Somewhere else' })
      .expect(200);
    expect((await open(id)).document).toEqual(issued.document);
    await owner.delete(path(`invoices/${id}`)).expect(409);

    await charged(1);
    const next = await draft();
    await issue(next, '52.00').expect(204);
    expect((await open(next)).invoice.number).toMatch(/-0002$/);
  });

  it('protects the trips of an issued invoice until it is void', async () => {
    const tripId = await charged(10);
    const id = await draft();
    const charge = async () =>
      openedChargeSchema.parse((await owner.get(path(`charges/${tripId}`)).expect(200)).body);
    expect((await charge()).invoice).toEqual({ id, number: null, isLocked: false });
    await issue(id, '70.00').expect(204);
    expect((await charge()).invoice).toMatchObject({ id, isLocked: true });

    for (const response of [
      await putCharge(tripId, 20),
      await correct(tripId, { escorts: 1 }),
      await owner
        .post(path(`trips/${tripId}/correct`))
        .send({ from: 'COMPLETED', to: 'CANCELLED', reason: 'x' }),
    ]) {
      expect(response.status).toBe(409);
      expect(codeOf(response.body)).toBe('trip_invoiced');
    }

    await makeVoid(id).expect(204);
    expect(await open(id)).toMatchObject({
      invoice: { state: 'VOID', total: '70.00', balance: '0.00' },
      voidReason: 'x',
      document: { items: [{ tripId }] },
    });
    expect((await list()).balanceDue).toBe('0.00');
    await putCharge(tripId, 20).expect(204);
    const again = await draft();
    await issue(again, '90.00').expect(204);
    expect((await open(again)).invoice.number).toMatch(/-0002$/);
    await makeVoid(id).expect(409);
  });

  it('does not issue a corrected trip before its price is checked', async () => {
    const tripId = await charged(10);
    const other = await payer('Other Plan');
    const id = await draft();
    expect((await correct(tripId, { payerId: other })).status).toBe(200);
    expect((await open(id)).document.items[0]?.isOutdated).toBe(true);
    expect(codeOf((await issue(id, '70.00').expect(409)).body)).toBe('invoice_needs_check');

    // The price is for another payer now, so the trip leaves this draft.
    await putCharge(tripId, 10).expect(204);
    expect((await open(id)).invoice).toMatchObject({ trips: 0, total: '0.00' });
    expect(codeOf((await issue(id, '0.00').expect(409)).body)).toBe('invoice_empty');
    expect((await open(await draft({ payerId: other }))).invoice.trips).toBe(1);
  });

  it('counts payments, and cancels a wrong one with a reason', async () => {
    await charged(10);
    const id = await draft();
    await pay(id, '10.00').expect(409);
    await issue(id, '70.00').expect(204);
    await pay(id, '20.00').expect(204);
    expect((await open(id)).invoice).toMatchObject({
      state: 'OPEN',
      paid: '20.00',
      balance: '50.00',
    });
    for (const [amount, change, field] of [
      ['50.01', {}, 'amount'],
      ['0', {}, 'amount'],
      ['-5', {}, 'amount'],
      ['5', { paidOn: '2099-01-01' }, 'paidOn'],
    ] as const) {
      const response = await pay(id, amount, change).expect(400);
      expect(response.body).toHaveProperty(['error', 'fields', field]);
    }
    expect(codeOf((await makeVoid(id).expect(409)).body)).toBe('invoice_has_payments');

    await pay(id, '50').expect(204);
    const paid = await open(id);
    expect(paid.invoice).toMatchObject({ state: 'PAID', balance: '0.00' });
    await pay(id, '1').expect(409);

    const last = paid.payments[1]?.id ?? expect.fail('no payment');
    const cancel = () =>
      owner.post(path(`invoices/${id}/payments/${last}/cancel`)).send({ reason: 'Wrong check' });
    await cancel().expect(204);
    expect(codeOf((await cancel().expect(409)).body)).toBe('payment_cancelled');
    expect(await open(id)).toMatchObject({
      invoice: { state: 'OPEN', balance: '50.00' },
      payments: [{ cancelReason: null }, { cancelReason: 'Wrong check' }],
    });
  });

  it('shows what is late', async () => {
    await charged(10);
    const late = await draft();
    await issue(late, '70.00').expect(204);
    await charged(5);
    const open2 = await draft();
    await issue(open2, '60.00').expect(204);
    await pay(late, '30').expect(204);
    await api.client.invoice.update({
      where: { id: late },
      data: { dueOn: new Date('2026-02-01') },
    });
    const sums = { invoices: 2, balanceDue: '100.00', overdue: '40.00', overdueInvoices: 1 };
    expect(await list()).toMatchObject({ total: 2, ...sums });
    expect(await list('OVERDUE')).toMatchObject({
      total: 1,
      items: [{ id: late, state: 'OVERDUE' }],
      ...sums,
    });
    expect((await list('UNPAID')).total).toBe(2);
    expect((await list('PAID')).total).toBe(0);
  });

  it('never bills a trip twice when two people bill at once', async () => {
    const tripId = await charged(10);
    const answers = await Promise.all([create(), create()]);
    expect(answers.map(({ status }) => status).sort()).toEqual([201, 409]);
    const { items } = await list();
    expect(items).toHaveLength(1);
    expect((await open(items[0]?.id ?? '')).document.items).toMatchObject([{ tripId }]);
  });

  it('checks the input, keeps companies apart and checks rights', async () => {
    await charged(10);
    for (const [change, field] of [
      [{ to: '2025-12-31' }, 'to'],
      [{ termDays: -1 }, 'termDays'],
      [{ payerId: FOREIGN_ID }, 'payerId'],
    ] as const) {
      expect((await create(change).expect(400)).body).toHaveProperty(['error', 'fields', field]);
    }
    const reader = await employee(['invoices:view']);
    await create({}, reader).expect(403);
    const id = await draft();
    await reader.get(path(`invoices/${id}`)).expect(200);
    await reader
      .post(path(`invoices/${id}/issue`))
      .send({ expectedTotal: '70.00' })
      .expect(403);
    await reader.delete(path(`invoices/${id}`)).expect(403);
    const dispatcher = await employee(['dispatch:edit', 'trips:edit']);
    await dispatcher.get(path('invoices')).expect(403);
    await dispatcher.get(path(`invoices/${id}`)).expect(403);

    const other = await api.createCompany(`foreign-invoices-${companyNumber}`);
    const stranger = await api.join(other.token);
    const theirs = (rest: string) => path(rest, other.companyId);
    await stranger.get(theirs(`invoices/${id}`)).expect(404);
    await stranger.delete(theirs(`invoices/${id}`)).expect(404);
    await stranger
      .post(theirs(`invoices/${id}/issue`))
      .send({ expectedTotal: '70.00' })
      .expect(404);
    await stranger
      .post(theirs('invoices'))
      .send({ ...INPUT, payerId: ids.payer })
      .expect(400);
    expect(
      invoicePageSchema.parse((await stranger.get(theirs('invoices')).expect(200)).body),
    ).toMatchObject({ total: 0, balanceDue: '0.00' });

    const used = await owner.delete(path(`records/payers/${ids.payer}`)).expect(409);
    expect(codeOf(used.body)).toBe('in_use');
  });
});
