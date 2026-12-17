import { describe, expect, it } from 'vitest';
import { billsEachPassenger, dueDay, invoiceNumber, invoiceState } from './invoices.js';

describe('invoices', () => {
  it('bills each private client, but a family with an address together', () => {
    const payer = (type: string, mailingAddress: string | null) =>
      billsEachPassenger({ type, mailingAddress });
    expect(payer('PRIVATE_PAY', null)).toBe(true);
    expect(payer('PRIVATE_PAY', '1 Elm St')).toBe(false);
    expect(payer('FACILITY', null)).toBe(false);
  });

  it('is overdue only after the last day for paying', () => {
    expect(invoiceState('ISSUED', '2026-12-15', '2026-12-15')).toBe('OPEN');
    expect(invoiceState('ISSUED', '2026-12-15', '2026-12-16')).toBe('OVERDUE');
    expect(invoiceState('PAID', '2026-12-15', '2026-12-16')).toBe('PAID');
    expect(invoiceState('DRAFT', null, '2026-12-16')).toBe('DRAFT');
  });

  it('writes the number and the last day for paying', () => {
    expect(invoiceNumber(2026, 7)).toBe('INV-2026-0007');
    expect(invoiceNumber(2026, 12345)).toBe('INV-2026-12345');
    expect(dueDay('2026-12-15', 30)).toBe('2027-01-14');
    expect(dueDay('2026-12-15', 0)).toBe('2026-12-15');
  });
});
