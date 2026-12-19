import { ROLES } from '@armoosa/domain';
import { z } from 'zod';
import { emailSchema, idSchema, optionalTextSchema, textSchema } from './common.js';
import { permissionSchema } from './permissions.js';
import { emailDeliverySchema } from './password-reset.js';
import { optionalReference } from './records/fields.js';

/** Owners are added only by the platform, never from the team page. */
const grantableRoleSchema = z.enum(['ADMIN', 'EMPLOYEE', 'DRIVER']);

/** Only a text for colleagues. It gives no rights. */
const jobTitle = optionalTextSchema(60);
export const jobTitleSchema = z.object({ jobTitle });
export type JobTitleInput = z.infer<typeof jobTitleSchema>;

const accessFields = z.object({
  role: grantableRoleSchema,
  permissions: z.array(permissionSchema),
  jobTitle,
  /** The driver record of this person. Needed for drivers, ignored for other roles. */
  driverId: optionalReference,
});

/** Without the record a driver can sign in but sees no runs. */
const hasDriverRecord = ({ role, driverId }: z.infer<typeof accessFields>) =>
  role !== 'DRIVER' || driverId !== null;
const DRIVER_MISSING = { path: ['driverId'], message: 'driver_missing' };

export const accessSchema = accessFields.refine(hasDriverRecord, DRIVER_MISSING);
export type AccessInput = z.infer<typeof accessSchema>;

export const inviteSchema = accessFields
  .extend({ email: emailSchema, firstName: textSchema(60), lastName: textSchema(60) })
  .refine(hasDriverRecord, DRIVER_MISSING);
export type InviteInput = z.infer<typeof inviteSchema>;

const personSchema = z.object({
  id: idSchema,
  email: z.string(),
  firstName: z.string(),
  lastName: z.string(),
  role: z.enum(ROLES),
  permissions: z.array(permissionSchema),
  jobTitle: z.string().nullable(),
  driverId: idSchema.nullable(),
  driverName: z.string().nullable(),
});

export const teamMemberSchema = personSchema.extend({ userId: idSchema, twoStep: z.boolean() });
export type TeamMember = z.infer<typeof teamMemberSchema>;

export const invitationSchema = personSchema.extend({ expiresAt: z.iso.datetime() });
export type Invitation = z.infer<typeof invitationSchema>;

export const teamSchema = z.object({
  members: z.array(teamMemberSchema),
  invitations: z.array(invitationSchema),
});
export type Team = z.infer<typeof teamSchema>;

/** The token is shown once. Only its hash is stored. */
export const createdInvitationSchema = z.object({
  invitation: invitationSchema,
  token: z.string(),
  /** Whether the person gets the link by email too. */
  delivery: emailDeliverySchema,
});
export type CreatedInvitation = z.infer<typeof createdInvitationSchema>;
