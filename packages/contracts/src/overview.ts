import { OVERVIEW_BOXES } from '@armoosa/domain';
import { z } from 'zod';
import { idSchema } from './common.js';
import { runProblemSchema } from './problems.js';
import { tripStatusSchema } from './trips.js';

const deadlineSchema = z.object({
  kind: z.enum(['vehicles', 'driverCredentials', 'drivers', 'authorizations']),
  recordId: idSchema,
  name: z.string(),
  /** Field that holds the date, for example `insuranceExpiresOn`. */
  field: z.string(),
  date: z.iso.date(),
});
export type Deadline = z.infer<typeof deadlineSchema>;

/** A passenger who still has to be picked up today. */
const pickupSchema = z.object({
  tripId: idSchema,
  status: tripStatusSchema,
  memberName: z.string(),
  pickupAt: z.iso.datetime(),
  /** The names of the places, or the addresses of places without a name. */
  from: z.string(),
  to: z.string(),
  /** `null` while nobody drives the trip. */
  runName: z.string().nullable(),
});
export type Pickup = z.infer<typeof pickupSchema>;

export const overviewBoxSchema = z.object({
  name: z.enum(OVERVIEW_BOXES),
  isShown: z.boolean(),
  isWide: z.boolean(),
});

/** How a person arranged the own overview in one company. The order is the order on the page. */
export const overviewLayoutSchema = z.object({
  boxes: z
    .array(overviewBoxSchema)
    .max(OVERVIEW_BOXES.length)
    .refine((boxes) => new Set(boxes.map(({ name }) => name)).size === boxes.length, {
      message: 'duplicate',
    }),
});
export type OverviewLayout = z.infer<typeof overviewLayoutSchema>;

/** In the order in which a new company needs them. */
export const FIRST_STEPS = [
  'COMPANY',
  'PAYERS',
  'MEMBERS',
  'DRIVERS',
  'VEHICLES',
  'TRIPS',
] as const;
export type FirstStep = (typeof FIRST_STEPS)[number];

/** Parts that the person may not see are missing. */
export const overviewSchema = z.object({
  /** Every box, also the hidden ones. */
  boxes: z.array(overviewBoxSchema),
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
  /** The nearest pickups of today, also those that are late. */
  pickups: z.array(pickupSchema).optional(),
  /** Reported on runs and still open, the most serious first. */
  problems: z.array(runProblemSchema).optional(),
  activeMembers: z.int().optional(),
  activeVehicles: z.int().optional(),
  activeDrivers: z.int().optional(),
  openIncidents: z.int().optional(),
  /** Vehicle checks with defects that nobody has repaired yet. */
  openDefects: z.int().optional(),
  /** Only until the company has its first trip. */
  firstSteps: z.array(z.object({ name: z.enum(FIRST_STEPS), isDone: z.boolean() })).optional(),
  /** Over, or within the next 30 days. The nearest first. */
  deadlines: z.array(deadlineSchema),
});
export type Overview = z.infer<typeof overviewSchema>;
