import {
  AMBULANCE_CONDITIONS,
  AMBULANCE_REASONS,
  CLAIM_ANSWERS,
  CLAIM_BATCH_STATES,
  CLAIM_ID_TYPES,
  CLAIM_PAYER_PROBLEMS,
  CLAIM_TRIP_PROBLEMS,
  CLAIM_TYPES,
  isNpi,
  REMITTED_STATES,
  type AmbulanceCondition,
  type AmbulanceReason,
  type ClaimFile,
} from '@armoosa/domain';
import { z } from 'zod';
import { idSchema, optionalTextSchema as optionalText } from './common.js';
import { cancelReasonSchema } from './invoices.js';
import {
  date,
  inOrder,
  optionalEmail,
  optionalMoney,
  optionalPhone,
  pastDate,
  reference,
} from './records/fields.js';
import { address } from './records/schemas.js';

const amount = z.string();
const day = z.iso.date();

/** Optional, so the set-up can be saved before everything is known. */
const optionalCode = (isValid: (value: string) => boolean, message: string) =>
  z
    .string()
    .trim()
    .toUpperCase()
    .nullish()
    .transform((value) => value || null)
    .refine((value) => value === null || isValid(value), { message });

export const claimSetupSchema = z.object({
  /** The legal name, like in the register of NPI numbers. */
  name: optionalText(60),
  npi: optionalCode(isNpi, 'invalid_npi'),
  /** The EIN. People often write it as `12-3456789`. */
  taxId: z
    .string()
    .nullish()
    .transform((value) => value?.replace(/[\s-]/g, '') || null)
    .refine((value) => value === null || /^\d{9}$/.test(value), { message: 'invalid_ein' }),
  taxonomy: optionalCode((value) => /^[0-9A-Z]{10}$/.test(value), 'invalid_taxonomy'),
  ...address,
  contactName: optionalText(60),
  phone: optionalPhone,
  email: optionalEmail,
  submitterIdType: z.enum(CLAIM_ID_TYPES),
  submitterId: optionalText(15),
  receiverIdType: z.enum(CLAIM_ID_TYPES),
  receiverId: optionalText(15),
  receiverName: optionalText(60),
  signaturesOnFile: z.boolean(),
  isTest: z.boolean(),
});
export type ClaimSetupInput = z.infer<typeof claimSetupSchema>;

const period = { payerId: reference, from: date, to: date };
const checkPeriod = { path: ['to'], message: 'end_before_start' };

export const claimPreviewQuerySchema = z
  .object(period)
  .refine(({ from, to }) => inOrder(from, to), checkPeriod);
export type ClaimPreviewQuery = z.infer<typeof claimPreviewQuerySchema>;

export const claimPreviewSchema = z.object({
  /** What the file would have now. */
  claims: z.int(),
  trips: z.int(),
  total: amount,
  isTest: z.boolean(),
  /** Nothing can be claimed while one of these is not empty. */
  missingSetup: z.array(z.string()),
  payerProblems: z.array(z.enum(CLAIM_PAYER_PROBLEMS)),
  notReady: z.int(),
  /** The first of them, oldest first. */
  notReadyTrips: z.array(
    z.object({
      tripId: idSchema,
      tripNumber: z.int(),
      serviceDate: day,
      memberId: idSchema,
      memberName: z.string(),
      problems: z.array(z.enum(CLAIM_TRIP_PROBLEMS)),
    }),
  ),
});
export type ClaimPreview = z.infer<typeof claimPreviewSchema>;

/** `expectedTotal` is what the person saw. Nothing is created when a price has just changed. */
export const newClaimBatchSchema = z
  .object({ ...period, expectedTotal: amount, isTest: z.boolean() })
  .refine(({ from, to }) => inOrder(from, to), checkPeriod);
export type NewClaimBatchInput = z.infer<typeof newClaimBatchSchema>;

/** `WAITING` and `REFUSED` are sent files with at least one such claim. */
export const CLAIM_BATCH_FILTERS = ['ALL', ...CLAIM_BATCH_STATES, 'WAITING', 'REFUSED'] as const;

export const claimBatchQuerySchema = z.object({
  state: z.enum(CLAIM_BATCH_FILTERS).default('ALL'),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
});
export type ClaimBatchQuery = z.infer<typeof claimBatchQuerySchema>;

export const claimBatchSchema = z.object({
  id: idSchema,
  number: z.int(),
  state: z.enum(CLAIM_BATCH_STATES),
  /** It cancels claims of another file at the payer and bills nothing. */
  isVoid: z.boolean(),
  payerId: idSchema,
  payerName: z.string(),
  from: day,
  to: day,
  /** Without cancelled claims, like the next two. */
  claims: z.int(),
  trips: z.int(),
  total: amount,
  paid: amount,
  /** Claims without a decision of the payer. */
  waiting: z.int(),
  refused: z.int(),
  savedBy: z.string(),
  savedAt: z.iso.datetime(),
  sentAt: z.iso.datetime().nullable(),
});
export type ClaimBatch = z.infer<typeof claimBatchSchema>;

export const claimBatchPageSchema = z.object({
  items: z.array(claimBatchSchema),
  total: z.int(),
  pageSize: z.int(),
});
export type ClaimBatchPage = z.infer<typeof claimBatchPageSchema>;

/** A claim in another file that replaces or cancels this one, or the other way around. */
const otherClaim = z
  .object({ number: z.string(), batchId: idSchema, isVoid: z.boolean() })
  .nullable();

export const openedClaimBatchSchema = z.object({
  batch: claimBatchSchema,
  currency: z.string(),
  /** Whether the payer takes corrected and cancelled claims in a file. */
  takesChanges: z.boolean(),
  claims: z.array(
    z.object({
      id: idSchema,
      number: z.string(),
      memberName: z.string(),
      serviceDate: day,
      tripNumbers: z.array(z.int()),
      /** For example `A0130-UJ`. */
      codes: z.array(z.string()),
      total: amount,
      cancelReason: z.string().nullable(),
      /** Cancelled, but the payer keeps it until another claim replaces or cancels it. */
      isCorrected: z.boolean(),
      corrects: otherClaim,
      correctedBy: otherClaim,
      answer: z.enum(CLAIM_ANSWERS).nullable(),
      paid: amount,
      payerNumber: z.string().nullable(),
      answers: z.array(
        z.object({
          id: idSchema,
          kind: z.enum(CLAIM_ANSWERS),
          answeredOn: day,
          amount: amount.nullable(),
          payerNumber: z.string().nullable(),
          reference: z.string().nullable(),
          note: z.string().nullable(),
          savedBy: z.string(),
          cancelReason: z.string().nullable(),
        }),
      ),
    }),
  ),
});
export type OpenedClaimBatch = z.infer<typeof openedClaimBatchSchema>;

/** An amount and a number of the payer belong to one claim. Without an amount it is paid in full. */
export const newClaimAnswerSchema = z
  .object({
    claimIds: z.array(idSchema).min(1).max(5000),
    kind: z.enum(CLAIM_ANSWERS),
    answeredOn: pastDate,
    amount: optionalMoney.refine((value) => value === null || Number(value) > 0, {
      message: 'missing',
    }),
    payerNumber: optionalText(50),
    reference: optionalText(80),
    note: optionalText(300),
  })
  .refine(({ kind, note }) => kind !== 'REFUSED' || note !== null, {
    path: ['note'],
    message: 'missing',
  })
  .refine(({ claimIds, payerNumber }) => claimIds.length === 1 || payerNumber === null, {
    path: ['payerNumber'],
    message: 'invalid',
  })
  .refine(
    ({ claimIds, kind, amount: sum }) => sum === null || (claimIds.length === 1 && kind === 'PAID'),
    {
      path: ['amount'],
      message: 'invalid',
    },
  );
export type NewClaimAnswerInput = z.infer<typeof newClaimAnswerSchema>;

/** Asks the payer to cancel claims that it already has. */
export const voidClaimsSchema = cancelReasonSchema.extend({
  claimIds: z.array(idSchema).min(1).max(5000),
});
export type VoidClaimsInput = z.infer<typeof voidClaimsSchema>;

/** Enough for the most claims. */
export const MAX_ANSWER_FILE_BYTES = 3 * 1024 * 1024;
export const MAX_ANSWER_FILE_CLAIMS = 5000;

/** The file 835 of a payer. It is read again when it is saved, because claims can change. */
export const answerFileSchema = z.object({
  content: z.string().min(1).max(MAX_ANSWER_FILE_BYTES),
  /** `false` only shows what the file would change. */
  save: z.boolean(),
});
export type AnswerFileInput = z.infer<typeof answerFileSchema>;

/** Unlike in the claims, the payer can also take money back. */
const signedAmount = z.string().regex(/^-?\d+\.\d{2}$/);

export const answerFileResultSchema = z.object({
  /** Answers. Zero after a check. */
  saved: z.int(),
  payments: z.array(
    z.object({
      payerName: z.string(),
      payeeName: z.string(),
      /** `false` when it is for another company. */
      isOurs: z.boolean(),
      reference: z.string().nullable(),
      method: z.string(),
      paidOn: day.nullable(),
      amount: signedAmount,
      /** A positive amount makes the payment smaller. */
      adjustments: z.array(
        z.object({ code: z.string(), reference: z.string().nullable(), amount: signedAmount }),
      ),
      isBalanced: z.boolean(),
      hasAllRows: z.boolean(),
      lines: z.array(
        z.object({
          state: z.enum(REMITTED_STATES),
          number: z.string(),
          /** The file of our claim. */
          batchId: idSchema.nullable(),
          /** As the payer writes it. */
          patient: z.string(),
          kind: z.enum(CLAIM_ANSWERS).nullable(),
          charged: signedAmount,
          paid: signedAmount,
          /** Codes of the payer, for example `CO-197 60.00`. */
          note: z.string().nullable(),
        }),
      ),
    }),
  ),
});
export type AnswerFileResult = z.infer<typeof answerFileResultSchema>;

export const claimDownloadSchema = z.object({ name: z.string(), content: z.string() });
export type ClaimDownload = z.infer<typeof claimDownloadSchema>;

/** What a person must still write on every form. */
export const CLAIM_FORM_NOTES = ['payer_address', 'medicare_box_11'] as const;

export const claimFormQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(10_000).default(1),
});
export type ClaimFormQuery = z.infer<typeof claimFormQuerySchema>;

/** The text for the paper forms CMS-1500 of one file. A page has the forms of some claims. */
export const claimFormsSchema = z.object({
  number: z.int(),
  payerName: z.string(),
  notes: z.array(z.enum(CLAIM_FORM_NOTES)),
  /** Claims, not sheets of paper. */
  total: z.int(),
  pageSize: z.int(),
  forms: z.array(
    z.object({
      claimNumber: z.string(),
      page: z.int(),
      pages: z.int(),
      marks: z.array(
        z.object({ box: z.string(), line: z.int(), column: z.number(), text: z.string() }),
      ),
      byHand: z.array(z.object({ box: z.string(), text: z.string() })),
    }),
  ),
});
export type ClaimForms = z.infer<typeof claimFormsSchema>;

const savedAddress = z.object({
  street: z.string(),
  unit: z.string().nullable(),
  city: z.string(),
  state: z.string(),
  zip: z.string(),
});
const place = z.object({ name: z.string().nullable(), address: savedAddress });

/** Everything in a saved file. It never changes again. */
export const claimFileSchema: z.ZodType<ClaimFile> = z.object({
  number: z.int(),
  createdAt: z.string(),
  isTest: z.boolean(),
  sender: z.object({
    name: z.string(),
    npi: z.string(),
    taxId: z.string(),
    taxonomy: z.string(),
    address: savedAddress,
    contactName: z.string(),
    phone: z.string(),
    email: z.string().nullable(),
    submitterIdType: z.enum(CLAIM_ID_TYPES),
    submitterId: z.string(),
    receiverIdType: z.enum(CLAIM_ID_TYPES),
    receiverId: z.string(),
    receiverName: z.string(),
  }),
  payer: z.object({
    name: z.string(),
    identifier: z.string(),
    claimType: z.enum(CLAIM_TYPES),
    placeOfService: z.string(),
    providerNumber: z.string().nullable(),
    sendsAddresses: z.boolean(),
  }),
  claims: z.array(
    z.object({
      number: z.string(),
      // Older files do not have it.
      replaces: z.string().nullable().default(null),
      isVoid: z.boolean().default(false),
      patient: z.object({
        id: z.string(),
        firstName: z.string(),
        middleName: z.string().nullable(),
        lastName: z.string(),
        birthDate: day,
        sex: z.string(),
        address: savedAddress,
      }),
      diagnoses: z.array(z.string()),
      authorization: z.string().nullable(),
      // Files from before this field was added do not have it.
      referrer: z
        .object({ firstName: z.string().nullable(), lastName: z.string(), npi: z.string() })
        .nullable()
        .default(null),
      ambulance: z
        .object({
          weightLb: z.int().nullable(),
          reason: z.enum(Object.keys(AMBULANCE_REASONS) as AmbulanceReason[]),
          conditions: z.array(z.enum(Object.keys(AMBULANCE_CONDITIONS) as AmbulanceCondition[])),
          stretcherPurpose: z.string().nullable(),
          pickupZip: z.string().nullable(),
        })
        .nullable()
        .default(null),
      total: amount,
      trips: z.array(
        z.object({
          tripId: idSchema,
          tripNumber: z.int(),
          serviceDate: day,
          from: place,
          to: place,
          miles: amount.nullable().default(null),
          lines: z.array(
            z.object({
              code: z.string(),
              modifiers: z.array(z.string()),
              units: amount,
              amount,
              note: z.string().nullable(),
            }),
          ),
        }),
      ),
    }),
  ),
});

/** Whether the file was uploaded to the payer or the clearinghouse. */
export const markSentSchema = z.object({ isSent: z.boolean() });
