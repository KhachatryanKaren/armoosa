import { z } from 'zod';
import { textSchema } from './common.js';

export const distanceUnitSchema = z.enum(['MILE', 'KILOMETER']);

function isTimezone(value: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

export const timezoneSchema = z.string().refine(isTimezone, { message: 'unknown_timezone' });

export const companySettingsSchema = z.object({
  name: textSchema(),
  timezone: timezoneSchema,
  currency: z.string().regex(/^[A-Z]{3}$/),
  distanceUnit: distanceUnitSchema,
  serviceStates: z.array(z.string().regex(/^[A-Z]{2}$/)).max(60),
  pickupWindowMinutes: z.int().min(0).max(240),
  dwellMinutes: z.int().min(0).max(240),
  willCallExpiryHours: z.int().min(1).max(48),
  lateCancelHours: z.int().min(0).max(168),
  onTimeToleranceMinutes: z.int().min(0).max(240),
  noShowWaitMinutes: z.int().min(0).max(120),
  allowFinishedTripCorrection: z.boolean(),
});
export type CompanySettings = z.infer<typeof companySettingsSchema>;
