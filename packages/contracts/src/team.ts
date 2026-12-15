import { ROLES } from '@armoosa/domain';
import { z } from 'zod';
import { emailSchema, idSchema, textSchema } from './common.js';
import { permissionSchema } from './permissions.js';
import { optionalReference } from './records/fields.js';

/** Owners are added only by the platform, never from the team page. */
const grantableRoleSchema = z.enum(['ADMIN', 'EMPLOYEE', 'DRIVER']);

export const accessSchema = z.object({
  role: grantableRoleSchema,
  permissions: z.array(permissionSchema),
  /** The driver record of this person. Ignored for other roles. */
  driverId: optionalReference,
});
export type AccessInput = z.infer<typeof accessSchema>;

export const inviteSchema = accessSchema.extend({
  email: emailSchema,
  firstName: textSchema(60),
  lastName: textSchema(60),
});
export type InviteInput = z.infer<typeof inviteSchema>;

const personSchema = z.object({
  id: idSchema,
  email: z.string(),
  firstName: z.string(),
  lastName: z.string(),
  role: z.enum(ROLES),
  permissions: z.array(permissionSchema),
  driverId: idSchema.nullable(),
  driverName: z.string().nullable(),
});

export const teamMemberSchema = personSchema.extend({ userId: idSchema });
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
});
export type CreatedInvitation = z.infer<typeof createdInvitationSchema>;
