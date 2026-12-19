import { z } from 'zod';

/** Where a reading was written down. */
export const ODOMETER_SOURCES = [
  'SHIFT_START',
  'SHIFT_END',
  'PICKUP',
  'DROPOFF',
  'FUEL',
  'MAINTENANCE',
  'VEHICLE',
] as const;

export const odometerHistorySchema = z.object({
  /** The newest first. */
  readings: z.array(
    z.object({
      value: z.int(),
      day: z.iso.date(),
      source: z.enum(ODOMETER_SOURCES),
      /** Who wrote it down, when that is known. */
      by: z.string().nullable(),
      /** Since the reading before. Less than zero means that one of the two is wrong. */
      distance: z.int().nullable(),
    }),
  ),
  /** There are older readings. */
  hasMore: z.boolean(),
});
export type OdometerHistory = z.infer<typeof odometerHistorySchema>;
