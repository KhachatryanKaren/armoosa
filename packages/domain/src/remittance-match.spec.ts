import { describe, expect, it } from 'vitest';
import { matchRemittances, type DatedAnswer, type SavedClaimState } from './remittance-match.js';
import type { Remittance, RemittedClaim } from './remittance.js';

const SETUP = { npi: '1234567893', taxId: '12-3456789' };
const TODAY = '2026-02-20';

const line = (change: Partial<RemittedClaim> = {}): RemittedClaim => ({
  number: 'C000001',
  patient: 'ROSE STONE',
  status: '1',
  charged: '70.00',
  paid: '70.00',
  payerNumber: 'ICN-1',
  reasons: null,
  ...change,
});
const reversal = (paid: string, change: Partial<RemittedClaim> = {}) =>
  line({ status: '22', charged: '-70.00', paid, ...change });
const payment = (claims: RemittedClaim[], change: Partial<Remittance> = {}): Remittance => ({
  reference: 'EFT-2',
  method: 'ACH',
  paidOn: '2026-02-12',
  amount: '0.00',
  payerName: 'Golden Plan',
  payeeName: 'Sun Rides',
  payeeNpi: '1234567893',
  payeeTaxId: null,
  adjustments: [],
  isBalanced: true,
  hasAllRows: true,
  claims,
  ...change,
});
const paidBefore = (amount: string, change: Partial<DatedAnswer> = {}): DatedAnswer => ({
  kind: 'PAID',
  amount,
  payerNumber: 'ICN-1',
  reference: 'EFT-1',
  answeredOn: '2026-02-01',
  ...change,
});
const saved = (
  answers: DatedAnswer[] = [],
  change: Partial<SavedClaimState> = {},
): SavedClaimState => ({
  number: 'C000001',
  total: '70.00',
  state: 'OPEN',
  isVoid: false,
  voidedBy: null,
  answers,
  ...change,
});

const match = (payments: Remittance[], claims = [saved()]) => {
  const { payments: matched, changes } = matchRemittances(payments, claims, SETUP, TODAY);
  return {
    states: matched.flatMap(({ lines }) => lines.map(({ state }) => state)),
    change: changes.get('C000001'),
    changed: [...changes.keys()],
    matched,
  };
};

describe('matchRemittances', () => {
  it('takes payments, refusals and claims that were sent on', () => {
    const { states, change } = match([payment([line({ paid: '55.00', reasons: 'CO-45 15.00' })])]);
    expect(states).toEqual(['NEW']);
    expect(change).toEqual({
      answers: [
        {
          kind: 'PAID',
          amount: '55.00',
          payerNumber: 'ICN-1',
          reference: 'EFT-2',
          answeredOn: '2026-02-12',
          note: 'CO-45 15.00',
        },
      ],
      standing: { answer: 'PAID', paid: '55.00', payerNumber: 'ICN-1' },
    });

    // Payers say "processed" also when they pay nothing.
    for (const [status, reasons, kind, note] of [
      ['1', 'CO-197 70.00', 'REFUSED', 'CO-197 70.00'],
      ['2', null, 'REFUSED', 'CLP-2'],
      ['4', 'CO-31 70.00', 'REFUSED', 'CO-31 70.00'],
      ['19', 'PR-1 70.00', 'ACCEPTED', 'CLP-19; PR-1 70.00'],
    ] as const) {
      const refused = match([payment([line({ status, reasons, paid: '0.00' })])]);
      expect(refused.change).toMatchObject({
        answers: [{ kind, amount: null, note }],
        standing: { answer: kind, paid: '0.00' },
      });
    }
  });

  it('does not save the same answer twice', () => {
    const before = paidBefore('40.00');
    const again = payment([line({ paid: '40.00' })], { reference: 'EFT-1' });
    expect(match([again], [saved([before])])).toMatchObject({ states: ['KNOWN'], changed: [] });
    // Entered by hand, with another text or none.
    for (const reference of ['Check EFT-1', null]) {
      expect(match([again], [saved([{ ...before, reference }])]).states).toEqual(['KNOWN']);
    }
    // Two parts of a claim can have the same price.
    const parts = payment([line({ paid: '35.00' }), line({ paid: '35.00' })]);
    expect(match([parts])).toMatchObject({
      states: ['NEW', 'NEW'],
      change: { standing: { paid: '70.00' } },
    });
    const half = saved([paidBefore('35.00', { reference: 'EFT-2' })]);
    expect(match([parts], [half])).toMatchObject({
      states: ['KNOWN', 'NEW'],
      change: { standing: { paid: '70.00' } },
    });
    // Another check with the same amount is another payment.
    const other = saved([paidBefore('35.00')]);
    const next = payment([line({ paid: '35.00' })]);
    expect(match([next], [other]).change?.standing.paid).toBe('70.00');
  });

  it('takes a payment back and pays the claim again', () => {
    const claims = [saved([paidBefore('50.00')])];
    const file = [payment([reversal('-50.00'), line({ paid: '60.00', payerNumber: 'ICN-2' })])];
    const { states, change } = match(file, claims);
    expect(states).toEqual(['NEW', 'NEW']);
    expect(change).toMatchObject({
      answers: [
        { kind: 'REFUSED', amount: null, note: 'CLP-22' },
        { kind: 'PAID', amount: '60.00' },
      ],
      standing: { answer: 'PAID', paid: '60.00', payerNumber: 'ICN-2' },
    });
    const after = [saved([paidBefore('50.00'), ...(change?.answers ?? [])])];
    expect(match(file, after)).toMatchObject({ states: ['KNOWN', 'KNOWN'], changed: [] });
  });

  it('reverses a refusal without a change', () => {
    const refused = saved([paidBefore('0', { kind: 'REFUSED', amount: null })]);
    const file = [payment([reversal('0.00'), line()])];
    expect(match(file, [refused])).toMatchObject({
      states: ['NO_CHANGE', 'NEW'],
      change: { standing: { answer: 'PAID', paid: '70.00' } },
    });
  });

  it('keeps a payment when a second insurance pays nothing', () => {
    const file = [payment([line({ status: '2', paid: '0.00' })])];
    expect(match(file, [saved([paidBefore('40.00')])])).toMatchObject({
      states: ['NO_CHANGE'],
      changed: [],
    });
  });

  it('leaves the whole claim to a person when one answer does not fit', () => {
    const paid = [saved([paidBefore('50.00')])];
    for (const [claims, state] of [
      [[reversal('-40.00'), line({ paid: '60.00' })], 'OTHER_TAKE_BACK'],
      [[line({ paid: '10.00' }), line({ paid: '10.01' })], 'MORE_THAN_CLAIM'],
      [[line({ paid: '10.00', charged: '71.00' })], 'OTHER_PRICE'],
      [[line({ paid: '10.00', status: '23' })], 'UNKNOWN_STATUS'],
      [[line({ paid: '-10.00' })], 'UNKNOWN_STATUS'],
      [[reversal('50.00')], 'UNKNOWN_STATUS'],
    ] as const) {
      const { states, changed } = match([payment([...claims])], paid);
      expect(new Set(states)).toEqual(new Set([state]));
      expect(changed).toEqual([]);
    }
  });

  it('adds up the prices of the parts of a claim', () => {
    const parts = [line({ charged: '50.00', paid: '40.00' }), line({ charged: '20', paid: '20' })];
    expect(match([payment(parts)]).states).toEqual(['NEW', 'NEW']);
  });

  it('finds only sent claims, and only in a file for this company', () => {
    const file = [payment([line(), line({ number: '4711' })])];
    expect(match(file).states).toEqual(['NEW', 'NOT_FOUND']);
    expect(match(file, [saved([], { state: 'NOT_SENT' })]).states[0]).toBe('NOT_SENT');
    const cancelled = [saved([], { state: 'CANCELLED' })];
    expect(match(file, cancelled).states[0]).toBe('CANCELLED');
    expect(match([payment([reversal('-70.00')])], cancelled).states).toEqual(['NO_CHANGE']);

    const to = (change: Partial<Remittance>) => match([payment([line()], change)]).states[0];
    expect(to({ payeeNpi: '1111111112' })).toBe('OTHER_COMPANY');
    expect(to({ payeeNpi: '1111111112', payeeTaxId: '123456789' })).toBe('NEW');
    expect(to({ payeeNpi: null })).toBe('NEW');
  });

  it('confirms a cancellation when the payer takes the old claim back', () => {
    const old = saved([paidBefore('60.00')], { state: 'CANCELLED', voidedBy: 'C000002' });
    const cancellation = saved([], { number: 'C000002', isVoid: true });
    const file = [payment([reversal('-60.00')])];
    const { matched, states, changed } = match(file, [old, cancellation]);
    expect({ states, changed }).toEqual({ states: ['NEW'], changed: ['C000002'] });
    expect(matched[0]?.lines).toMatchObject([{ kind: 'ACCEPTED', note: 'CLP-22' }]);

    const accepted = paidBefore('0', { kind: 'ACCEPTED', amount: null, reference: null });
    const done = saved([accepted], { number: 'C000002', isVoid: true });
    expect(match(file, [old, done]).states).toEqual(['KNOWN']);
    const unsent = { ...cancellation, state: 'NOT_SENT' as const };
    expect(match(file, [old, unsent]).states).toEqual(['NOT_SENT']);

    // Some payers may answer with the number of the cancellation.
    const named = (claim: RemittedClaim) =>
      match([payment([{ ...claim, number: 'C000002' }])], [old, cancellation]).states;
    expect(named(reversal('-60.00'))).toEqual(['NEW']);
    expect(named(line({ paid: '0.00' }))).toEqual(['UNKNOWN_STATUS']);
    expect(named(reversal('-60.00', { charged: '-71.00' }))).toEqual(['OTHER_PRICE']);
  });

  it('never saves a day in the future, and puts a late file at its day', () => {
    const dayOf = (paidOn: string | null) =>
      match([payment([line()], { paidOn })]).change?.answers[0]?.answeredOn;
    expect(dayOf('2026-02-23')).toBe(TODAY);
    expect(dayOf(null)).toBe(TODAY);

    const refusedLater = saved([
      paidBefore('0', { kind: 'REFUSED', amount: null, answeredOn: '2026-02-15' }),
    ]);
    expect(match([payment([line()])], [refusedLater]).change?.standing).toMatchObject({
      answer: 'REFUSED',
      paid: '0.00',
    });
  });
});
