import { z } from 'zod';
import { loginCodeSchema, loginSchema, newPasswordSchema } from './auth.js';

/**
 * What happened to an email. `test`: written into the folder `.emails` on the developer's
 * computer and sent to nobody. `off`: this server cannot send emails.
 */
export const emailDeliverySchema = z.enum(['sent', 'test', 'off', 'failed']);
export type EmailDelivery = z.infer<typeof emailDeliverySchema>;

export const forgotPasswordSchema = loginSchema.pick({ email: true });
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;

/** The same for every address, so nobody learns who has an account. */
export const forgotPasswordAnswerSchema = z.object({ delivery: emailDeliverySchema });
export type ForgotPasswordAnswer = z.infer<typeof forgotPasswordAnswerSchema>;

export const resetPasswordSchema = z.object({
  token: z.string().min(20).max(1000),
  newPassword: newPasswordSchema,
  /** Asked with `code_needed`: the email alone must not go around two-step login. */
  code: loginCodeSchema.optional(),
});
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
