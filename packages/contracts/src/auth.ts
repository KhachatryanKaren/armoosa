import { ROLES } from '@armoosa/domain';
import { z } from 'zod';
import { emailSchema, idSchema, textSchema } from './common.js';
import { permissionSchema } from './permissions.js';
import { distanceUnitSchema, timezoneSchema } from './settings.js';

/** A long password is stronger than a short one with special characters. */
export const newPasswordSchema = z
  .string()
  .min(1)
  .max(128)
  .refine((value) => value.length >= 12, { message: 'password_too_short' });

const passwordSchema = z.string().min(1).max(128);

/** Six digits of the authenticator app, or a recovery code. Spaces and dashes do not matter. */
export const loginCodeSchema = z
  .string()
  .max(40)
  .transform((value) => value.replace(/[\s-]/g, '').toUpperCase())
  .refine((value) => /^(\d{6}|[A-Z2-7]{16})$/.test(value), { message: 'wrong_code' });

export const loginSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  /** Asked with `code_needed` when the person uses two-step login. */
  code: loginCodeSchema.optional(),
});
export type LoginInput = z.infer<typeof loginSchema>;

/** A new company and its owner. */
export const registerSchema = z.object({
  companyName: textSchema(),
  firstName: textSchema(60),
  lastName: textSchema(60),
  email: emailSchema,
  password: newPasswordSchema,
  /** Read from the browser, so a strange value must not stop the person. */
  timezone: timezoneSchema.catch('America/Los_Angeles'),
});
export type RegisterInput = z.infer<typeof registerSchema>;

export const sessionCompanySchema = z.object({
  id: idSchema,
  name: z.string(),
  slug: z.string(),
  role: z.enum(ROLES),
  /** What the person can really do, already calculated from role and permissions. */
  permissions: z.array(permissionSchema),
  jobTitle: z.string().nullable(),
  timezone: z.string(),
  currency: z.string(),
  distanceUnit: distanceUnitSchema,
  /** Everybody except drivers needs two-step login here. */
  twoStepRequired: z.boolean(),
});
export type SessionCompany = z.infer<typeof sessionCompanySchema>;

export const sessionSchema = z.object({
  user: z.object({
    id: idSchema,
    email: z.string(),
    firstName: z.string(),
    lastName: z.string(),
    twoStep: z.boolean(),
  }),
  companies: z.array(sessionCompanySchema),
});
export type Session = z.infer<typeof sessionSchema>;

export const invitationTokenSchema = z.object({ token: z.string().min(20).max(100) });

export const invitationPreviewSchema = z.object({
  companyName: z.string(),
  email: z.string(),
  firstName: z.string(),
  lastName: z.string(),
  role: z.enum(ROLES),
  /** The person already has a login and only confirms their password. */
  hasAccount: z.boolean(),
});
export type InvitationPreview = z.infer<typeof invitationPreviewSchema>;

export const acceptInvitationSchema = z.discriminatedUnion('hasAccount', [
  invitationTokenSchema.extend({
    hasAccount: z.literal(true),
    password: passwordSchema,
    code: loginCodeSchema.optional(),
  }),
  invitationTokenSchema.extend({
    hasAccount: z.literal(false),
    firstName: textSchema(60),
    lastName: textSchema(60),
    password: newPasswordSchema,
  }),
]);
export type AcceptInvitationInput = z.infer<typeof acceptInvitationSchema>;
