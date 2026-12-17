import {
  APPROVAL_STATUSES,
  CHARGE_LINE_TYPES,
  MILE_ROUNDINGS,
  NO_SHOW_PROBLEMS,
} from '@armoosa/domain';
import { z } from 'zod';
import { idSchema, optionalTextSchema, textSchema } from './common.js';
import { miles, wholeNumber } from './records/fields.js';
import { tripSchema } from './trips.js';

/**
 * `TODO`: without a charge, or corrected after it was charged.
 * `APPROVAL`: a no-show that waits for the answer of a second person.
 */
export const CHARGE_STATES = ['TODO', 'APPROVAL', 'CHARGED', 'ALL'] as const;

export const chargeQuerySchema = z.object({
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  state: z.enum(CHARGE_STATES).default('TODO'),
  search: z.string().trim().max(80).optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
});
export type ChargeQuery = z.infer<typeof chargeQuerySchema>;

/** Why a trip costs nothing. */
export const notBilledSchema = z.enum([...NO_SHOW_PROBLEMS, 'cancelled']);
export type NotBilledReason = z.infer<typeof notBilledSchema>;

const amount = z.string();

const chargeSummarySchema = z.object({
  total: amount,
  loadedMiles: amount,
  notBilledReason: notBilledSchema.nullable(),
  /** The trip was corrected afterwards, so somebody has to check the price. */
  isOutdated: z.boolean(),
});

export const chargePageSchema = z.object({
  items: z.array(z.object({ trip: tripSchema, charge: chargeSummarySchema.nullable() })),
  total: z.int(),
  pageSize: z.int(),
  /** Sum of the saved charges that need no check, over all pages. */
  sum: amount,
  /** No-shows that this person can approve or refuse now. */
  toApprove: z.int(),
});
export type ChargePage = z.infer<typeof chargePageSchema>;

/**
 * Prices as they are saved with a charge. Later changes of the rate schedule do not touch it.
 * Older charges were saved before the fields with a default existed.
 */
export const ratesSchema = z.object({
  baseFare: amount,
  perLoadedMile: amount,
  perDeadheadMile: amount,
  mileRounding: z.enum(MILE_ROUNDINGS).default('EXACT'),
  minimumFare: amount,
  freeWaitMinutes: z.int(),
  perWaitMinute: amount,
  waitBlockMinutes: z.int().default(1),
  noShowFee: amount,
  lateCancelFee: amount,
  escortFee: amount,
  baseCode: z.string().nullable(),
  mileageCode: z.string().nullable(),
  waitCode: z.string().nullable(),
  deadheadCode: z.string().nullable().default(null),
  escortCode: z.string().nullable().default(null),
  noShowCode: z.string().nullable().default(null),
});

export const chargeLineSchema = z.object({
  type: z.enum(CHARGE_LINE_TYPES),
  code: z.string().nullable(),
  units: amount,
  rate: amount,
  amount,
});

/** Helps to fill in a new charge. */
const suggestionSchema = z.object({
  loadedMiles: amount.nullable(),
  /** The payer, the odometer, or the last charged trip between the same two addresses. */
  milesBy: z.enum(['payer', 'odometer', 'route']).nullable(),
  /** The day of that last trip. */
  milesFrom: z.iso.date().nullable(),
  /** From the saved arrival and pickup. */
  waitMinutes: z.int().nullable(),
});

export const openedChargeSchema = z.object({
  trip: tripSchema,
  pickedUpAt: z.iso.datetime().nullable(),
  droppedOffAt: z.iso.datetime().nullable(),
  noShowReason: z.string().nullable(),
  /** What is missing before a price can be calculated. */
  problem: z.enum(['no_payer', 'no_rate']).nullable(),
  notBilledReason: notBilledSchema.nullable(),
  rateName: z.string().nullable(),
  /** The saved prices, or those of today for a new charge. */
  rates: ratesSchema.nullable(),
  /** Prices of today, when they are not the saved ones. */
  newRates: ratesSchema.nullable(),
  charge: chargeSummarySchema
    .extend({
      deadheadMiles: amount,
      waitMinutes: z.int(),
      lines: z.array(chargeLineSchema),
      savedBy: z.string(),
      savedAt: z.iso.datetime(),
    })
    .nullable(),
  /** The last question about billing this no-show, and its answer. */
  approval: z
    .object({
      status: z.enum(APPROVAL_STATUSES).exclude(['EXPIRED']),
      reason: z.string(),
      askedBy: z.string(),
      askedAt: z.iso.datetime(),
      /** Nobody can answer their own question. */
      isOwn: z.boolean(),
      answeredBy: z.string().nullable(),
      answer: z.string().nullable(),
    })
    .nullable(),
  /** The invoice with this trip. Only a draft still lets the price change. */
  invoice: z
    .object({ id: idSchema, number: z.string().nullable(), isLocked: z.boolean() })
    .nullable(),
  /** The insurance claim with this trip. */
  claim: z.object({ batchId: idSchema, number: z.string() }).nullable(),
  suggestion: suggestionSchema,
});
export type OpenedCharge = z.infer<typeof openedChargeSchema>;

export const saveChargeSchema = z.object({
  loadedMiles: miles,
  deadheadMiles: miles,
  waitMinutes: wholeNumber(0, 600),
  /** Takes the prices of today for a trip that was charged before. */
  useNewRates: z.boolean(),
  /** What the person saw. Saving is refused when prices or the trip have just changed. */
  expectedTotal: amount,
});
export type SaveChargeInput = z.infer<typeof saveChargeSchema>;

export const MAX_CHARGES_AT_ONCE = 100;

export const readyChargeQuerySchema = chargeQuerySchema.pick({
  from: true,
  to: true,
  search: true,
});
export type ReadyChargeQuery = z.infer<typeof readyChargeQuerySchema>;

/** Trips without a price that can be priced together, because only the miles can be missing. */
export const readyChargesSchema = z.object({
  items: z.array(
    z.object({
      trip: tripSchema,
      rates: ratesSchema,
      notBilledReason: notBilledSchema.nullable(),
      suggestion: suggestionSchema,
    }),
  ),
  /** Of the same days, but somebody has to open each of them. */
  others: z.int(),
  /** They come when these are saved. */
  later: z.int(),
});
export type ReadyCharges = z.infer<typeof readyChargesSchema>;

export const saveChargesSchema = z.object({
  items: z
    .array(
      saveChargeSchema
        .pick({ loadedMiles: true, waitMinutes: true, expectedTotal: true })
        .extend({ tripId: idSchema }),
    )
    .min(1)
    .max(MAX_CHARGES_AT_ONCE)
    .refine((items) => new Set(items.map(({ tripId }) => tripId)).size === items.length, {
      message: 'invalid',
    }),
});
export type SaveChargesInput = z.infer<typeof saveChargesSchema>;

export const askApprovalSchema = z.object({ reason: textSchema(300) });

export const answerApprovalSchema = z
  .object({ approve: z.boolean(), answer: optionalTextSchema(300) })
  .refine(({ approve, answer }) => approve || answer !== null, {
    path: ['answer'],
    message: 'missing',
  });
export type AnswerApprovalInput = z.infer<typeof answerApprovalSchema>;
