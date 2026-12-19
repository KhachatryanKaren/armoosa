/** `ISSUED` is waiting for money. `VOID` was wrong, and its trips can be billed again. */
export const INVOICE_STATUSES = ['DRAFT', 'ISSUED', 'PAID', 'VOID'] as const;
export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];

/** What people see. Being late is not saved, because it changes with the day. */
export const INVOICE_STATES = ['DRAFT', 'OPEN', 'OVERDUE', 'PAID', 'VOID'] as const;
export type InvoiceState = (typeof INVOICE_STATES)[number];

export const PAYMENT_METHODS = ['CHECK', 'BANK_TRANSFER', 'CARD', 'CASH', 'OTHER'] as const;

/**
 * One payer record can stand for all private clients. They must never see the trips of each other,
 * so every passenger gets an own invoice. A private payer with an own address is one family that
 * pays together.
 */
export const billsEachPassenger = (payer: {
  readonly type: string;
  readonly mailingAddress: string | null;
}): boolean => payer.type === 'PRIVATE_PAY' && payer.mailingAddress === null;

export function invoiceState(
  status: InvoiceStatus,
  dueOn: string | null,
  today: string,
): InvoiceState {
  if (status !== 'ISSUED') {
    return status;
  }
  return dueOn !== null && dueOn < today ? 'OVERDUE' : 'OPEN';
}

/** For example `INV-2026-0001`. */
export const invoiceNumber = (year: number, sequence: number): string =>
  `INV-${year}-${String(sequence).padStart(4, '0')}`;

/** The last day for paying. A calendar day has no timezone, so it is counted in UTC. */
export const dueDay = (issuedOn: string, termDays: number): string =>
  new Date(Date.parse(issuedOn) + termDays * 86_400_000).toISOString().slice(0, 10);
