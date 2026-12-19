import { INVOICE_STATES, PAYMENT_METHODS } from '@armoosa/domain';
import { z } from 'zod';
import { chargeLineSchema } from './charges.js';
import { idSchema, optionalTextSchema as optionalText, textSchema as text } from './common.js';
import {
  date,
  inOrder,
  money,
  optionalReference,
  pastDate,
  reference,
  wholeNumber,
} from './records/fields.js';
import { tripStatusSchema } from './trips.js';

const amount = z.string();
const day = z.iso.date();

/** `UNPAID` is open or overdue. */
export const INVOICE_FILTERS = ['ALL', 'DRAFT', 'UNPAID', 'OVERDUE', 'PAID', 'VOID'] as const;

export const invoiceQuerySchema = z.object({
  state: z.enum(INVOICE_FILTERS).default('ALL'),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
});
export type InvoiceQuery = z.infer<typeof invoiceQuerySchema>;

const period = { payerId: reference, from: date, to: date };
const checkPeriod = { path: ['to'], message: 'end_before_start' };

export const invoicePreviewQuerySchema = z
  .object(period)
  .refine(({ from, to }) => inOrder(from, to), checkPeriod);
export type InvoicePreviewQuery = z.infer<typeof invoicePreviewQuerySchema>;

export const invoicePreviewSchema = z.object({
  /** Trips that the invoice would have now. */
  trips: z.int(),
  total: amount,
  /** Finished trips of the period without a price, or with one that needs a check. */
  notReady: z.int(),
  /** Only for private clients: each of them gets an own invoice. Otherwise empty. */
  passengers: z.array(
    z.object({ memberId: idSchema, name: z.string(), trips: z.int(), total: amount }),
  ),
});
export type InvoicePreview = z.infer<typeof invoicePreviewSchema>;

export const newInvoiceSchema = z
  .object({
    ...period,
    /** One private client. Without it every private client of the period gets an invoice. */
    memberId: optionalReference,
    termDays: wholeNumber(0, 365),
    note: optionalText(500),
  })
  .refine(({ from, to }) => inOrder(from, to), checkPeriod);
export type NewInvoiceInput = z.infer<typeof newInvoiceSchema>;

export const createdInvoicesSchema = z.object({ ids: z.array(idSchema) });
export type CreatedInvoices = z.infer<typeof createdInvoicesSchema>;

export const invoiceSchema = z.object({
  id: idSchema,
  /** A draft has no number yet. */
  number: z.string().nullable(),
  state: z.enum(INVOICE_STATES),
  payerId: idSchema,
  payerName: z.string(),
  /** The private client who gets it, and not the payer. */
  memberName: z.string().nullable(),
  from: day,
  to: day,
  issuedOn: day.nullable(),
  dueOn: day.nullable(),
  trips: z.int(),
  total: amount,
  paid: amount,
  balance: amount,
});
export type Invoice = z.infer<typeof invoiceSchema>;

export const invoicePageSchema = z.object({
  items: z.array(invoiceSchema),
  total: z.int(),
  pageSize: z.int(),
  /** Over all invoices of the company. */
  invoices: z.int(),
  balanceDue: amount,
  overdue: amount,
  overdueInvoices: z.int(),
});
export type InvoicePage = z.infer<typeof invoicePageSchema>;

/** Everything on the paper. Saved when the invoice is issued, so it never changes again. */
export const invoiceDocumentSchema = z.object({
  company: z.object({
    name: z.string(),
    address: z.string().nullable(),
    phone: z.string().nullable(),
    email: z.string().nullable(),
    taxId: z.string().nullable(),
    paymentInstructions: z.string().nullable(),
  }),
  payer: z.object({
    name: z.string(),
    address: z.string().nullable(),
    contact: z.string().nullable(),
  }),
  items: z.array(
    z.object({
      tripId: idSchema,
      tripNumber: z.int(),
      /** Older invoices were saved without it. */
      payerTripNumber: z.string().nullable().default(null),
      serviceDate: day,
      status: tripStatusSchema,
      memberName: z.string(),
      memberNumber: z.string().nullable(),
      levelOfService: z.string(),
      from: z.string(),
      to: z.string(),
      authorizationNumber: z.string().nullable(),
      lines: z.array(chargeLineSchema),
      amount,
      /** Only in a draft: the trip was corrected, so its price needs a check. */
      isOutdated: z.boolean(),
    }),
  ),
});
export type InvoiceDocument = z.infer<typeof invoiceDocumentSchema>;

export const openedInvoiceSchema = z.object({
  invoice: invoiceSchema,
  currency: z.string(),
  termDays: z.int(),
  note: z.string().nullable(),
  voidReason: z.string().nullable(),
  document: invoiceDocumentSchema,
  payments: z.array(
    z.object({
      id: idSchema,
      paidOn: day,
      amount,
      method: z.enum(PAYMENT_METHODS),
      reference: z.string().nullable(),
      savedBy: z.string(),
      cancelReason: z.string().nullable(),
    }),
  ),
});
export type OpenedInvoice = z.infer<typeof openedInvoiceSchema>;

/** What the person saw. Issuing is refused when a price has just changed. */
export const issueInvoiceSchema = z.object({ expectedTotal: amount });

export const newPaymentSchema = z.object({
  paidOn: pastDate,
  amount: money.refine((value) => Number(value) > 0, { message: 'missing' }),
  method: z.enum(PAYMENT_METHODS),
  reference: optionalText(80),
});
export type NewPaymentInput = z.infer<typeof newPaymentSchema>;

/** Why an invoice or a payment was wrong. */
export const cancelReasonSchema = z.object({ reason: text(300) });
