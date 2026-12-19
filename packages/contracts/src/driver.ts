import {
  DRIVER_STEP_NAMES,
  INSPECTION_ITEMS,
  INSPECTION_PHASES,
  MOST_POSITIONS,
  MOST_SPEED,
  MOST_SECONDS_AGO,
} from '@armoosa/domain';
import { z } from 'zod';
import { idSchema, optionalTextSchema } from './common.js';
import { MOST_QUESTIONS, questionSchema } from './inspections.js';
import { optionalOdometer, optionalReference } from './records/fields.js';
import { drawingSchema, signatureSchema } from './signatures.js';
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
 * Chosen by the device and saved there before it asks for a new login. When the answer is lost,
 * the device asks again with the same id and gets the same new token.
 */
const renewalId = z.string().min(20).max(100);

export const appRenewalSchema = refreshTokenSchema.extend({ renewalId });
export type AppRenewal = z.infer<typeof appRenewalSchema>;

/** The website sends its token as a cookie. Pages opened before an update send no body. */
export const webRenewalSchema = z.object({ renewalId: renewalId.optional() }).optional();
export type WebRenewal = z.infer<typeof webRenewalSchema>;

/**
 * Measured by the phone between the step and sending it, so a wrong clock does not matter
 * and a step without internet keeps its real time.
 */
const secondsAgo = z.int().min(0).max(MOST_SECONDS_AGO);

export const locationSchema = z.object({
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
    /** Why nobody signed. Older versions of the app do not send it, and no odometer. */
    unsignedReason: optionalTextSchema(300),
    odometer: optionalOdometer,
  })
  .superRefine(({ to, noShowReasonId, signature, unsignedReason, odometer }, context) => {
    const refuse = (path: string, message: string) =>
      context.addIssue({ code: 'custom', path: [path], message });
    if (to === 'NO_SHOW' && noShowReasonId === null) refuse('noShowReasonId', 'missing');
    if (to !== 'COMPLETED' && signature !== null) refuse('signature', 'invalid_value');
    if (unsignedReason !== null && (to !== 'COMPLETED' || signature !== null)) {
      refuse('unsignedReason', 'invalid_value');
    }
    if (odometer !== null && to !== 'ON_BOARD' && to !== 'COMPLETED') {
      refuse('odometer', 'invalid_value');
    }
  });
export type DriverStepInput = z.infer<typeof driverStepSchema>;

export const shiftStepSchema = z.object({
  secondsAgo,
  odometer: optionalOdometer,
});
export type ShiftStepInput = z.infer<typeof shiftStepSchema>;

export const finishShiftSchema = shiftStepSchema.extend({
  /** The driver signs the log of the trips. Older versions of the app do not send it. */
  signature: drawingSchema.nullish().transform((drawing) => drawing ?? null),
});
export type FinishShiftInput = z.infer<typeof finishShiftSchema>;

/** The state of the plan that the driver has read: the `version` of the run. */
export const readRunSchema = z.object({ version: z.string().min(1).max(64) });
export type ReadRunInput = z.infer<typeof readRunSchema>;

export const inspectVehicleSchema = z
  .object({
    phase: z.enum(INSPECTION_PHASES),
    secondsAgo,
    defects: z.array(z.enum(INSPECTION_ITEMS)).max(INSPECTION_ITEMS.length),
    /** Own questions of the company. Older apps know none, and not the vehicle. */
    ownDefects: z.array(questionSchema).max(MOST_QUESTIONS).default([]),
    /** The vehicle that the driver looked at. The office can change it meanwhile. */
    vehicleId: idSchema.nullable().default(null),
    note: optionalTextSchema(1000),
    /** The driver decides. A small defect does not stop the vehicle. */
    isSafe: z.boolean(),
  })
  .superRefine(({ defects, ownDefects, note, isSafe }, context) => {
    const count = defects.length + ownDefects.length;
    const refuse = (path: string, message: string) =>
      context.addIssue({ code: 'custom', path: [path], message });
    if (new Set(defects).size !== defects.length) refuse('defects', 'invalid_value');
    if (new Set(ownDefects).size !== ownDefects.length) refuse('ownDefects', 'invalid_value');
    if (count > 0 && note === null) refuse('note', 'missing');
    if (count === 0 && !isSafe) refuse('defects', 'missing');
  });
export type InspectVehicleInput = z.infer<typeof inspectVehicleSchema>;

export const savePositionsSchema = z.object({
  positions: z
    .array(
      /** Sending the same position again does nothing. */
      locationSchema.extend({
        id: idSchema,
        secondsAgo,
        /** Meters in a second. Older apps send none. */
        speed: z.number().min(0).max(MOST_SPEED).nullable().default(null),
      }),
    )
    .min(1)
    .max(MOST_POSITIONS),
});
export type SavePositionsInput = z.infer<typeof savePositionsSchema>;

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
  /** The defaults read a plan that an older version of the app has saved. */
  pickupOdometer: z.int().nullable().default(null),
  dropoffOdometer: z.int().nullable().default(null),
});
export type DriverTrip = z.infer<typeof driverTripSchema>;

export const driverRunSchema = z.object({
  id: idSchema,
  name: z.string(),
  serviceDate: z.iso.date(),
  startTime: z.string(),
  endTime: z.string(),
  breaks: z.array(z.string()).default([]),
  /** Where the run starts. */
  garageName: z.string().nullable().default(null),
  vehicleName: z.string().nullable(),
  vehicleHasLift: z.boolean(),
  /** The vehicle that the driver checks: of the shift, or of the plan before it. */
  vehicleId: idSchema.nullable().default(null),
  /** The checks of this vehicle that are done. */
  inspected: z.array(z.enum(INSPECTION_PHASES)).default([]),
  needsCheck: z.boolean().default(false),
  isUnsafe: z.boolean().default(false),
  notes: z.string().nullable(),
  shift: z
    .object({
      startedAt: moment,
      endedAt: moment.nullable(),
      startOdometer: z.int().nullable(),
      /** For older apps. The same as `inspected` of the run. */
      inspected: z.array(z.enum(INSPECTION_PHASES)),
    })
    .nullable(),
  trips: z.array(driverTripSchema),
  /** Changes with everything that the driver has to know about the run. */
  version: z.string(),
  /** The version that the office knows as read. */
  readVersion: z.string().nullable(),
});
export type DriverRun = z.infer<typeof driverRunSchema>;

/** Everything for the app at once, so it can go on without internet. */
export const driverWorkSchema = z.object({
  today: z.iso.date(),
  timezone: z.string(),
  noShowWaitMinutes: z.int(),
  asksOdometer: z.boolean().default(false),
  noShowReasons: z.array(z.object({ id: idSchema, label: z.string() })),
  runs: z.array(driverRunSchema),
  /** What the driver checks. A check that the company does not want is missing. */
  forms: z
    .array(
      z.object({
        phase: z.enum(INSPECTION_PHASES),
        items: z.array(z.enum(INSPECTION_ITEMS)),
        questions: z.array(z.string()),
      }),
    )
    .default(() =>
      INSPECTION_PHASES.map((phase) => ({ phase, items: [...INSPECTION_ITEMS], questions: [] })),
    ),
  /** Messages of the office and of groups that the driver has not read. */
  unreadMessages: z.int().default(0),
});
export type DriverWork = z.infer<typeof driverWorkSchema>;
