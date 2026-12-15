import { DRIVER_STEP_NAMES, MOST_SECONDS_AGO } from '@armoosa/domain';
import { z } from 'zod';
import { idSchema, optionalTextSchema } from './common.js';
import { optionalReference, optionalWholeNumber } from './records/fields.js';
import { signatureSchema } from './signatures.js';
import { tripStatusSchema } from './trips.js';

/** The app keeps these itself, because it has no browser cookies. */
export const appTokensSchema = z.object({
  accessToken: z.string(),
  /** Missing when the same token was exchanged a moment ago. */
  refreshToken: z.string().nullable(),
});
export type AppTokens = z.infer<typeof appTokensSchema>;

export const refreshTokenSchema = z.object({ refreshToken: z.string().min(20).max(100) });

/**
 * Measured by the phone between the step and sending it, so a wrong clock does not matter
 * and a step without internet keeps its real time.
 */
const secondsAgo = z.int().min(0).max(MOST_SECONDS_AGO);

const locationSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  accuracy: z.number().min(0).max(100_000),
});
export type Location = z.infer<typeof locationSchema>;

export const driverStepSchema = z
  .object({
    /** Sending the same step again does nothing. */
    requestId: idSchema,
    from: tripStatusSchema,
    to: z.enum(DRIVER_STEP_NAMES),
    secondsAgo,
    noShowReasonId: optionalReference,
    note: optionalTextSchema(300),
    /** The driver tried to call the passenger. A payer can ask for it before a no-show. */
    calledSecondsAgo: secondsAgo.nullable(),
    location: locationSchema.nullable(),
    signature: signatureSchema.nullable(),
  })
  .superRefine(({ to, noShowReasonId, signature }, context) => {
    const refuse = (path: string, message: string) =>
      context.addIssue({ code: 'custom', path: [path], message });
    if (to === 'NO_SHOW' && noShowReasonId === null) refuse('noShowReasonId', 'missing');
    if (to !== 'COMPLETED' && signature !== null) refuse('signature', 'invalid_value');
  });
export type DriverStepInput = z.infer<typeof driverStepSchema>;

export const shiftStepSchema = z.object({
  secondsAgo,
  odometer: optionalWholeNumber(0, 2_000_000),
});
export type ShiftStepInput = z.infer<typeof shiftStepSchema>;

const moment = z.iso.datetime();
const placeSchema = z.object({ label: z.string().nullable(), address: z.string() });

/** Only what a driver needs for the trip. No payer, price or diagnosis. */
export const driverTripSchema = z.object({
  id: idSchema,
  number: z.int(),
  status: tripStatusSchema,
  passengerName: z.string(),
  passengerPhone: z.string().nullable(),
  passengerAlert: z.string().nullable(),
  pickupAt: moment.nullable(),
  pickupUntil: moment.nullable(),
  appointmentAt: moment.nullable(),
  pickup: placeSchema,
  stops: z.array(placeSchema),
  dropoff: placeSchema,
  levelOfService: z.string(),
  escorts: z.int(),
  careAttendants: z.int(),
  notes: z.string().nullable(),
  arrivedAt: moment.nullable(),
});
export type DriverTrip = z.infer<typeof driverTripSchema>;

export const driverRunSchema = z.object({
  id: idSchema,
  name: z.string(),
  serviceDate: z.iso.date(),
  startTime: z.string(),
  endTime: z.string(),
  vehicleName: z.string().nullable(),
  notes: z.string().nullable(),
  shift: z
    .object({
      startedAt: moment,
      endedAt: moment.nullable(),
      startOdometer: z.int().nullable(),
    })
    .nullable(),
  trips: z.array(driverTripSchema),
});
export type DriverRun = z.infer<typeof driverRunSchema>;

/** Everything for the app at once, so it can go on without internet. */
export const driverWorkSchema = z.object({
  today: z.iso.date(),
  timezone: z.string(),
  noShowWaitMinutes: z.int(),
  noShowReasons: z.array(z.object({ id: idSchema, label: z.string() })),
  runs: z.array(driverRunSchema),
});
export type DriverWork = z.infer<typeof driverWorkSchema>;
