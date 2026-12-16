import { z } from 'zod';
import { loginCodeSchema, loginSchema, newPasswordSchema } from './auth.js';
import { idSchema } from './common.js';

/** One place where the person is signed in: a browser or the driver app. */
export const signedInDeviceSchema = z.object({
  id: idSchema,
  /** The device that asks. */
  isCurrent: z.boolean(),
  userAgent: z.string().nullable(),
  /** Address at the sign-in. */
  ip: z.string().nullable(),
  signedInAt: z.iso.datetime(),
  /** Exact to about 15 minutes, because the login is renewed that often. */
  lastUsedAt: z.iso.datetime(),
});
export type SignedInDevice = z.infer<typeof signedInDeviceSchema>;

export const signedInDevicesSchema = z.array(signedInDeviceSchema);

export const changePasswordSchema = loginSchema
  .pick({ password: true })
  .extend({
    newPassword: newPasswordSchema,
    /** Needed when the person uses two-step login. */
    code: loginCodeSchema.optional(),
  })
  .refine(({ password, newPassword }) => password !== newPassword, {
    path: ['newPassword'],
    message: 'same_password',
  });
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
