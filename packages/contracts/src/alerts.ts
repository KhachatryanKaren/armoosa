import { ALERT_KINDS } from '@armoosa/domain';
import { z } from 'zod';
import { idSchema } from './common.js';
import { distanceUnitSchema } from './settings.js';
import { tripStatusSchema } from './trips.js';

/** Together they name one alert. The moment is a part of it, so a changed plan warns again. */
const alertKeySchema = z.object({
  kind: z.enum(ALERT_KINDS),
  /** The trip, the shift, the run or the problem. */
  subjectId: idSchema,
  /** The planned time, the last sign of life, the last reading or the report. */
  moment: z.iso.datetime(),
});

export const alertSchema = alertKeySchema.extend({
  day: z.iso.date(),
  trip: z
    .object({
      id: idSchema,
      number: z.int(),
      memberName: z.string(),
      memberPhone: z.string().nullable(),
      status: tripStatusSchema,
    })
    .nullable(),
  run: z
    .object({
      id: idSchema,
      name: z.string(),
      driverName: z.string().nullable(),
      driverPhone: z.string().nullable(),
    })
    .nullable(),
  /** Only for a reported problem. */
  problem: z.object({ type: z.string(), description: z.string() }).nullable(),
  /** Only for fast driving, in the distance unit of the company in an hour. */
  speed: z.object({ top: z.int(), limit: z.int(), unit: distanceUnitSchema }).nullable(),
  /** The people of the trip itself, and those of its driver. */
  dispatcherIds: z.array(idSchema),
  driverDispatcherIds: z.array(idSchema),
  /** Who said that they take care of it. */
  handled: z.object({ by: z.string(), at: z.iso.datetime() }).nullable(),
});
export type Alert = z.infer<typeof alertSchema>;

export const alertsSchema = z.array(alertSchema);

export const handleAlertSchema = alertKeySchema;
export type HandleAlertInput = z.infer<typeof handleAlertSchema>;
