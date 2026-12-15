import { z } from 'zod';
import { idSchema } from './common.js';

/** People of the office who can be responsible for drivers and trips. */
export const dispatchersSchema = z.array(
  z.object({
    userId: idSchema,
    name: z.string(),
    /** Can open the dispatch board now. Others can only stay where they already are. */
    canDispatch: z.boolean(),
  }),
);
export type Dispatchers = z.infer<typeof dispatchersSchema>;

export const responsibleSchema = z.object({
  userIds: z
    .array(idSchema)
    .max(20)
    .transform((ids) => [...new Set(ids)]),
});
export type Responsible = z.infer<typeof responsibleSchema>;
