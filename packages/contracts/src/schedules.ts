import { z } from 'zod';
import { optionalTextSchema as optionalText } from './common.js';
import { optionalDate } from './records/fields.js';

/** How many days ahead trips and runs can be created from repeating plans. */
export const MAX_DAYS_AHEAD = 31;
export const USUAL_DAYS_AHEAD = 14;

/** Creates everything that is missing from today until this day. */
export const createPlannedSchema = z.object({ until: z.iso.date() });
export type CreatePlannedInput = z.infer<typeof createPlannedSchema>;

export const createdPlannedSchema = z.object({
  created: z.int(),
  /** What was left out, with a reason that a person can solve. */
  skipped: z.array(
    z.object({
      name: z.string(),
      day: z.iso.date().nullable(),
      reason: z.enum(['member_not_active', 'name_taken']),
    }),
  ),
});
export type CreatedPlanned = z.infer<typeof createdPlannedSchema>;

/** Cancels trips of one standing order that have not started, for example during a hospital stay. */
export const cancelPlannedSchema = z
  .object({
    from: z.iso.date(),
    /** Empty: every later day. */
    until: optionalDate,
    note: optionalText(300),
  })
  .superRefine(({ from, until }, context) => {
    if (until !== null && until < from) {
      context.addIssue({ code: 'custom', path: ['until'], message: 'end_before_start' });
    }
  });
export type CancelPlannedInput = z.infer<typeof cancelPlannedSchema>;

export const cancelledPlannedSchema = z.object({ cancelled: z.int() });
export type CancelledPlanned = z.infer<typeof cancelledPlannedSchema>;
