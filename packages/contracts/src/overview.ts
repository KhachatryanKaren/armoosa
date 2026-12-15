import { z } from 'zod';
import { idSchema } from './common.js';
import { runProblemSchema } from './problems.js';

const deadlineSchema = z.object({
  kind: z.enum(['vehicles', 'driverCredentials', 'drivers', 'authorizations']),
  recordId: idSchema,
  name: z.string(),
  /** Field that holds the date, for example `insuranceExpiresOn`. */
  field: z.string(),
  date: z.iso.date(),
});
export type Deadline = z.infer<typeof deadlineSchema>;

/** Parts that the person may not see are missing. */
export const overviewSchema = z.object({
  /** Trips of today in the timezone of the company. Cancelled trips are not counted. */
  today: z
    .object({
      trips: z.int(),
      unassigned: z.int(),
      willCalls: z.int(),
      inProgress: z.int(),
      completed: z.int(),
    })
    .optional(),
  /** Reported on runs and still open, the most serious first. */
  problems: z.array(runProblemSchema).optional(),
  activeMembers: z.int().optional(),
  activeVehicles: z.int().optional(),
  activeDrivers: z.int().optional(),
  openIncidents: z.int().optional(),
  /** Over, or within the next 30 days. The nearest first. */
  deadlines: z.array(deadlineSchema),
});
export type Overview = z.infer<typeof overviewSchema>;
