import { describe, expect, it } from 'vitest';
import {
  calculateCharge,
  noShowProblem,
  waitedMinutes,
  type ChargeFacts,
  type NoShowRules,
  type Rates,
} from './charges.js';

const rates: Rates = {
  baseFare: '50.00',
  perLoadedMile: '3.26',
  perDeadheadMile: '0.00',
  mileRounding: 'EXACT',
  minimumFare: '0.00',
  freeWaitMinutes: 10,
  perWaitMinute: '0.50',
  waitBlockMinutes: 1,
  noShowFee: '25.00',
  lateCancelFee: '15.00',
  escortFee: '10.00',
  baseCode: 'A0130',
  mileageCode: 'A0425',
  waitCode: null,
  deadheadCode: null,
  escortCode: null,
  noShowCode: null,
};
const facts: ChargeFacts = {
  status: 'COMPLETED',
  escorts: 1,
  loadedMiles: '6.21',
  deadheadMiles: '0',
  waitMinutes: 25,
  noShowProblem: null,
};
const charge = (change: Partial<ChargeFacts> = {}, prices: Partial<Rates> = {}) =>
  calculateCharge({ ...facts, ...change }, { ...rates, ...prices });

describe('charge of a trip', () => {
  it('adds base fare, miles, paid waiting and escorts', () => {
    expect(charge()).toEqual({
      lines: [
        { type: 'BASE', code: 'A0130', units: '1.00', rate: '50.00', amount: '50.00' },
        { type: 'LOADED_MILES', code: 'A0425', units: '6.21', rate: '3.26', amount: '20.24' },
        { type: 'WAIT', code: null, units: '15.00', rate: '0.50', amount: '7.50' },
        { type: 'ESCORT', code: null, units: '1.00', rate: '10.00', amount: '10.00' },
      ],
      total: '87.74',
    });
  });

  it('rounds half a cent up and stays exact where normal numbers fail', () => {
    const only = { escorts: 0, waitMinutes: 0 };
    const miles = (loadedMiles: string, perLoadedMile: string) =>
      charge({ ...only, loadedMiles }, { perLoadedMile, baseFare: '0' }).total;
    // 1.005 is stored as 1.00499… by JavaScript.
    expect(miles('0.5', '2.01')).toBe('1.01');
    expect(miles('1.1', '1.15')).toBe('1.27');
    expect(miles('99999.99', '99999999.99')).toBe('9999998999000.00');
  });

  it('lifts only the ride up to the lowest fare', () => {
    const { lines, total } = charge({}, { minimumFare: '80' });
    expect(lines.find(({ type }) => type === 'MINIMUM')?.amount).toBe('9.76');
    expect(total).toBe('97.50');
    expect(charge({}, { minimumFare: '70.24' }).total).toBe('87.74');
  });

  it('rounds miles and waiting up like the payer counts them', () => {
    const unitsOf = (prices: Partial<Rates>, change: Partial<ChargeFacts> = {}) =>
      charge(change, prices).lines.map(({ type, units, amount }) => [type, units, amount]);
    expect(unitsOf({ mileRounding: 'TENTH_UP' })).toContainEqual(['LOADED_MILES', '6.30', '20.54']);
    expect(unitsOf({ mileRounding: 'WHOLE_UP' })).toContainEqual(['LOADED_MILES', '7.00', '22.82']);
    expect(unitsOf({ mileRounding: 'WHOLE_UP' }, { loadedMiles: '7' })).toContainEqual([
      'LOADED_MILES',
      '7.00',
      '22.82',
    ]);
    expect(unitsOf({ waitBlockMinutes: 30 })).toContainEqual(['WAIT', '30.00', '15.00']);
    expect(unitsOf({ waitBlockMinutes: 30 }, { waitMinutes: 10 })).not.toContainEqual(
      expect.arrayContaining(['WAIT']),
    );
  });

  it('keeps the billing code of every line', () => {
    const codes = { deadheadCode: 'A0380', escortCode: 'T2001', noShowCode: 'A0130-TP' };
    const codesOf = (change: Partial<ChargeFacts>) =>
      charge(change, { ...codes, perDeadheadMile: '1' }).lines.map(({ code }) => code);
    expect(codesOf({ deadheadMiles: '2' })).toEqual(['A0130', 'A0425', 'A0380', null, 'T2001']);
    expect(codesOf({ status: 'NO_SHOW' })).toEqual(['A0130-TP']);
    expect(codesOf({ status: 'LATE_CANCEL' })).toEqual(['A0130-TP']);
  });

  it('charges only the fee when nobody was driven', () => {
    expect(charge({ status: 'NO_SHOW' }).total).toBe('25.00');
    expect(charge({ status: 'LATE_CANCEL' }).total).toBe('15.00');
    expect(charge({ status: 'NO_SHOW', noShowProblem: 'no_arrival' })).toEqual({
      lines: [],
      total: '0.00',
    });
    expect(charge({ status: 'CANCELLED' }).total).toBe('0.00');
  });
});

const at = (time: string) => new Date(`2026-12-15T${time}:00Z`);

describe('waiting', () => {
  it('counts from the planned pickup when the driver came earlier', () => {
    expect(waitedMinutes(at('08:40'), at('09:00'), at('09:12'))).toBe(12);
    expect(waitedMinutes(at('09:05'), at('09:00'), at('09:12'))).toBe(7);
    expect(waitedMinutes(at('08:40'), at('09:00'), at('08:50'))).toBe(0);
    expect(waitedMinutes(null, at('09:00'), at('09:12'))).toBeNull();
  });
});

describe('a no-show', () => {
  const rules: NoShowRules = {
    paysNoShow: true,
    reasonBillable: true,
    minWaitMinutes: 10,
    isApproved: false,
    waitFrom: 'WINDOW_OPEN',
    lateGraceMinutes: 5,
    evidence: 'NONE',
    withoutArrival: 'NEVER',
  };
  const times = {
    arrivedAt: at('08:55'),
    leftAt: at('09:10'),
    pickupAt: at('09:00'),
    pickupUntil: at('09:15'),
  };

  it.each<[Partial<NoShowRules>, Partial<Record<keyof typeof times, Date | null>>, string | null]>([
    [{}, {}, null],
    [{ paysNoShow: false }, {}, 'payer_does_not_pay'],
    [{ reasonBillable: false }, {}, 'reason_not_billable'],
    [{}, { arrivedAt: null }, 'no_arrival'],
    [{ withoutArrival: 'WITH_APPROVAL' }, { arrivedAt: null }, 'needs_approval'],
    [{ withoutArrival: 'ALWAYS' }, { arrivedAt: null }, null],
    [{}, { arrivedAt: at('09:21'), leftAt: at('09:40') }, 'arrived_late'],
    [{}, { arrivedAt: at('09:20'), leftAt: at('09:40') }, null],
    [{}, { leftAt: at('09:09') }, 'waited_too_short'],
    [{ waitFrom: 'ARRIVAL' }, { leftAt: at('09:05') }, null],
    [{}, { leftAt: null }, 'waited_too_short'],
    [{ evidence: 'LOCATION' }, {}, 'proof_needed'],
  ])('with %o and %o: %s', (change, moments, expected) => {
    expect(
      noShowProblem(
        { ...rules, ...change },
        { ...times, ...moments },
        { hasLocation: false, hasCall: false },
      ),
    ).toBe(expected);
  });

  it.each([
    ['LOCATION', true, false, null],
    ['LOCATION', false, true, 'proof_needed'],
    ['CONTACT_ATTEMPT', false, true, null],
    ['CONTACT_ATTEMPT', true, false, 'proof_needed'],
    ['BOTH', true, true, null],
    ['BOTH', true, false, 'proof_needed'],
  ])('with proof %s, location %s and call %s: %s', (evidence, hasLocation, hasCall, expected) => {
    expect(noShowProblem({ ...rules, evidence }, times, { hasLocation, hasCall })).toBe(expected);
  });
});
