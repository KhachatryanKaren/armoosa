import { z } from 'zod';
import { loginCodeSchema, loginSchema } from './auth.js';

/** Two-step login of the signed-in person. */
export const twoStepSchema = z.object({
  isOn: z.boolean(),
  recoveryCodesLeft: z.int(),
});
export type TwoStep = z.infer<typeof twoStepSchema>;

export const startTwoStepSchema = loginSchema.pick({ password: true });
export type StartTwoStepInput = z.infer<typeof startTwoStepSchema>;

/** The password again, and a code when the person uses two-step login. */
export const identitySchema = loginSchema.pick({ password: true, code: true });
export type IdentityInput = z.infer<typeof identitySchema>;

/** For the authenticator app: as a link inside a QR code, and as letters to type. */
export const twoStepSecretSchema = z.object({ secret: z.string(), uri: z.string() });
export type TwoStepSecret = z.infer<typeof twoStepSecretSchema>;

export const confirmTwoStepSchema = z.object({ code: loginCodeSchema });
export type ConfirmTwoStepInput = z.infer<typeof confirmTwoStepSchema>;

/** Both steps again, so an open computer is not enough to weaken the login. */
export const twoStepProofSchema = startTwoStepSchema.extend({ code: loginCodeSchema });
export type TwoStepProof = z.infer<typeof twoStepProofSchema>;

/** Shown once. Only their hashes are stored. */
export const recoveryCodesSchema = z.object({ codes: z.array(z.string()) });
export type RecoveryCodes = z.infer<typeof recoveryCodesSchema>;
