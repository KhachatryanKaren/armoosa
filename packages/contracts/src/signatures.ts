import { SIGNERS } from '@armoosa/domain';
import { z } from 'zod';
import { textSchema } from './common.js';

/** Straight lines only, so a drawing can never contain anything else. */
export const drawingSchema = z
  .string()
  .max(20_000)
  .regex(/^(?:M\d{1,4} \d{1,4}(?:L\d{1,4} \d{1,4})+)+$/);

export const signatureSchema = z.object({
  signer: z.enum(SIGNERS),
  name: textSchema(120),
  drawing: drawingSchema,
});
export type Signature = z.infer<typeof signatureSchema>;
