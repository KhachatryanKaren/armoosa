import { z } from 'zod';
import { optionalTextSchema, textSchema } from './common.js';
import { optionalEmail, optionalPhone } from './records/fields.js';
import { MAX_DAYS_AHEAD } from './schedules.js';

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
  /** Zero turns the alert off. */
  pickupSoonMinutes: z.int().min(0).max(240),
  appointmentRiskMinutes: z.int().min(0).max(240),
  lateRepeatMinutes: z.int().min(0).max(240),
  willCallWaitMinutes: z.int().min(0).max(240),
  /** In the distance unit in an hour. Zero turns the alert off. */
  speedLimit: z.int().min(0).max(200),
  /** Runs are created this many days ahead every night. Zero: only by hand. */
  runDaysAhead: z.int().min(0).max(MAX_DAYS_AHEAD),
  allowFinishedTripCorrection: z.boolean(),
  /** The driver app asks for the odometer at each pickup and drop-off. */
  tripOdometer: z.boolean(),
  /** Everybody except drivers must use two-step login. */
  twoStepRequired: z.boolean(),
  /** Printed on invoices. */
  billingAddress: optionalTextSchema(300),
  billingPhone: optionalPhone,
  billingEmail: optionalEmail,
  taxId: optionalTextSchema(40),
  paymentInstructions: optionalTextSchema(500),
});
export type CompanySettings = z.infer<typeof companySettingsSchema>;
