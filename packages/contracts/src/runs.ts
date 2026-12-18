import { WEEKDAYS } from '@armoosa/domain';
import { z } from 'zod';
import { idSchema } from './common.js';

/** In one request. More runs are sent in several parts. */
export const MAX_CHOSEN_RUNS = 200;

/** What can be different from run to run. */
export const RUN_GROUP_PARTS = ['unitId', 'driverId', 'vehicleId', 'workHours'] as const;

/** The runs of one schedule that a list of runs would show. */
export const runGroupSchema = z.object({
  /** Of the schedule. */
  id: idSchema,
  name: z.string(),
  weekdays: z.array(z.enum(WEEKDAYS)),
  /** What the runs have now, because single runs can be changed. */
  startTime: z.string(),
  endTime: z.string(),
  unitName: z.string().nullable(),
  driverName: z.string().nullable(),
  vehicleName: z.string().nullable(),
  /** Empty when the runs have different ones. */
  status: z.string().nullable(),
  /** Not the same in all of these runs. */
  differs: z.array(z.enum(RUN_GROUP_PARTS)),
  runs: z.int(),
  firstDay: z.iso.date(),
  lastDay: z.iso.date(),
  /** The runs that have not started, the nearest first. Only these can be changed together. */
  plannedIds: z.array(idSchema),
});
export type RunGroup = z.infer<typeof runGroupSchema>;
export const runGroupsSchema = z.array(runGroupSchema);

const runIds = z
  .array(idSchema)
  .min(1)
  .max(MAX_CHOSEN_RUNS)
  .transform((ids) => [...new Set(ids)]);

export const changeRunsSchema = z.discriminatedUnion('action', [
  z
    .object({
      action: z.literal('assign'),
      runIds,
      /** Missing: it stays as it is. `null`: nobody. */
      driverId: idSchema.nullable().optional(),
      vehicleId: idSchema.nullable().optional(),
    })
    .refine(({ driverId, vehicleId }) => driverId !== undefined || vehicleId !== undefined, {
      path: ['driverId'],
      message: 'missing',
    }),
  z.object({ action: z.literal('cancel'), runIds }),
]);
export type ChangeRunsInput = z.infer<typeof changeRunsSchema>;

export const changedRunsSchema = z.object({
  changed: z.int(),
  /** Started, finished or deleted meanwhile. */
  closed: z.int(),
  /** Cannot be cancelled while there are trips on them. */
  withTrips: z.int(),
});
export type ChangedRuns = z.infer<typeof changedRunsSchema>;
