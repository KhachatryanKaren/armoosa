import { z } from 'zod';
import { idSchema } from './common.js';

/** In one conversation. */
export const MOST_PINS = 20;

/** Stays on top of its conversation until somebody takes it off. */
export const pinSchema = z.object({
  id: idSchema,
  authorName: z.string(),
  text: z.string(),
  sentAt: z.iso.datetime(),
  pinnedByName: z.string(),
});
export type Pin = z.infer<typeof pinSchema>;
/** The last pinned one first. */
export const pinsSchema = z.array(pinSchema);
