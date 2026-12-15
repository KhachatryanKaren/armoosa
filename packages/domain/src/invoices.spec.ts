import { describe, expect, it } from 'vitest';
import { dueDay, invoiceNumber, invoiceState } from './invoices.js';

describe('invoices', () => {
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
