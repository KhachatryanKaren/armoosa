import { PROBLEM_TYPES } from '@armoosa/domain';
import { z } from 'zod';
import { idSchema, textSchema as text } from './common.js';
import { optionalReference } from './records/fields.js';

/** A problem on a run. It is saved as an incident, so it stays in the records of the fleet. */
export const reportProblemSchema = z.object({
  type: z.enum(PROBLEM_TYPES),
  /** Empty: the whole run. */
  tripId: optionalReference,
  description: text(1000),
  /** Puts trips that have not started back to "Not assigned". */
  releaseTrips: z.boolean(),
});
export type ReportProblemInput = z.infer<typeof reportProblemSchema>;

export const resolveProblemSchema = z.object({ actionTaken: text(1000) });
export type ResolveProblemInput = z.infer<typeof resolveProblemSchema>;

/** A reported problem that is still open. */
export const problemSchema = z.object({
  id: idSchema,
  /** Any type of incident, because it can be corrected later. */
  type: z.string(),
  severity: z.string(),
  description: z.string(),
  tripId: idSchema.nullable(),
  reportedAt: z.iso.datetime(),
});
export type Problem = z.infer<typeof problemSchema>;

export const runProblemSchema = problemSchema.extend({
  runName: z.string(),
  day: z.iso.date(),
});
export type RunProblem = z.infer<typeof runProblemSchema>;
