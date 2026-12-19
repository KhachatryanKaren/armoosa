import { describe, expect, it } from 'vitest';
import { claimStanding, type ClaimAnswer } from './claim-answers.js';

const answer = (kind: ClaimAnswer['kind'], change: Partial<ClaimAnswer> = {}): ClaimAnswer => ({
  kind,
  amount: null,
  payerNumber: null,
  ...change,
});

describe('claimStanding', () => {
  it('waits without an answer', () => {
    expect(claimStanding([])).toEqual({ answer: null, paid: '0.00', payerNumber: null });
  });

  it('adds up payments and keeps the number of the payer', () => {
    expect(
      claimStanding([
        answer('ACCEPTED', { payerNumber: 'X1' }),
        answer('PAID', { amount: '10.10' }),
        answer('PAID', { amount: '20.20' }),
        answer('ACCEPTED'),
      ]),
    ).toEqual({ answer: 'PAID', paid: '30.30', payerNumber: 'X1' });
  });

  it('has no money after a later refusal, and can be paid again', () => {
    const refused = [answer('PAID', { amount: '50.00' }), answer('REFUSED', { payerNumber: 'X2' })];
    expect(claimStanding(refused)).toEqual({ answer: 'REFUSED', paid: '0.00', payerNumber: 'X2' });
    expect(claimStanding([...refused, answer('PAID', { amount: '7.00' })]).paid).toBe('7.00');
  });
});
