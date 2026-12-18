import { z } from 'zod';
import { idSchema, optionalTextSchema as optionalText } from './common.js';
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

/** What a created run takes over from its schedule. */
export const PLANNED_RUN_FIELDS = [
  'name',
  'startTime',
  'endTime',
  'breaks',
  'unitId',
  'driverId',
  'vehicleId',
  'attendants',
  'vehicleGroupId',
  'garageId',
  'notes',
] as const;

/** More runs than one schedule can have ahead. */
export const MAX_RUN_DIFFERENCES = 100;

const plannedValue = z.union([z.string(), z.number()]).nullable();

/** A created run from today on that no longer looks like its schedule. */
export const runDifferenceSchema = z.object({
  runId: idSchema,
  name: z.string(),
  day: z.iso.date(),
  /** `cancel`: the schedule has no run on this day any more. */
  action: z.enum(['update', 'cancel']),
  /** Units, drivers and everything else that has a name are given by it. */
  changes: z.array(
    z.object({ field: z.enum(PLANNED_RUN_FIELDS), before: plannedValue, after: plannedValue }),
  ),
  /** Trips on the run that were not cancelled. */
  trips: z.int(),
  /** A person has changed these values for this day, so they may be different on purpose. */
  changedByHand: z.boolean(),
  /** Why the run has to stay as it is. */
  blocked: z.enum(['started', 'has_trips', 'name_taken']).nullable(),
});
export type RunDifference = z.infer<typeof runDifferenceSchema>;
export const runDifferencesSchema = z.array(runDifferenceSchema);

export const updateRunsSchema = z.object({
  runIds: z.array(idSchema).min(1).max(MAX_RUN_DIFFERENCES),
});
export type UpdateRunsInput = z.infer<typeof updateRunsSchema>;

export const updatedRunsSchema = z.object({ updated: z.int(), cancelled: z.int() });
export type UpdatedRuns = z.infer<typeof updatedRunsSchema>;
