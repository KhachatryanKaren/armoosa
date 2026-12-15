import { TRIP_STATUSES } from '@armoosa/domain';
import { z } from 'zod';
import { idSchema, optionalTextSchema as optionalText, textSchema as text } from './common.js';
import {
  date,
  optionalReference,
  optionalWholeNumber,
  reference,
  wholeNumber,
} from './records/fields.js';

export const tripStatusSchema = z.enum(TRIP_STATUSES);

/** Clock time in the company's timezone. */
export const clockTimeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const optionalTime = z
  .union([z.literal(''), clockTimeSchema])
  .nullish()
  .transform((value) => value || null);

const tripFields = z.object({
  memberId: reference,
  serviceDate: date,
  /** The clinic calls when the passenger is ready, so there is no pickup time yet. */
  willCall: z.boolean(),
  pickupTime: optionalTime,
  /** Empty: the company setting. */
  windowMinutes: optionalWholeNumber(0, 240),
  appointmentTime: optionalTime,
  pickupFacilityId: optionalReference,
  pickupLabel: optionalText(60),
  pickupAddress: text(300),
  dropoffFacilityId: optionalReference,
  dropoffLabel: optionalText(60),
  dropoffAddress: text(300),
  levelOfServiceId: reference,
  payerId: optionalReference,
  authorizationId: optionalReference,
  escorts: wholeNumber(0, 10),
  careAttendants: wholeNumber(0, 10),
  notes: optionalText(2000),
});

type TripTimes = Pick<z.infer<typeof tripFields>, 'willCall' | 'pickupTime' | 'appointmentTime'>;

function checkTimes(trip: TripTimes, context: z.RefinementCtx): void {
  const { willCall, pickupTime, appointmentTime } = trip;
  if (!willCall && pickupTime === null) {
    context.addIssue({ code: 'custom', path: ['pickupTime'], message: 'invalid_type' });
  }
  if (pickupTime !== null && appointmentTime !== null && appointmentTime <= pickupTime) {
    context.addIssue({
      code: 'custom',
      path: ['appointmentTime'],
      message: 'appointment_before_pickup',
    });
  }
}

export const tripInputSchema = tripFields.superRefine(checkTimes);
export type TripInput = z.infer<typeof tripInputSchema>;

export const newTripSchema = tripFields
  .extend({
    /** Also creates the way back, with the two addresses exchanged. */
    returnTrip: z.enum(['NONE', 'WILL_CALL', 'TIMED']),
    returnTime: optionalTime,
  })
  .superRefine((trip, context) => {
    checkTimes(trip, context);
    if (trip.returnTrip !== 'TIMED') {
      return;
    }
    if (trip.returnTime === null) {
      context.addIssue({ code: 'custom', path: ['returnTime'], message: 'invalid_type' });
    } else if (trip.pickupTime !== null && trip.returnTime <= trip.pickupTime) {
      context.addIssue({ code: 'custom', path: ['returnTime'], message: 'return_before_pickup' });
    } else if (trip.appointmentTime !== null && trip.returnTime <= trip.appointmentTime) {
      context.addIssue({
        code: 'custom',
        path: ['returnTime'],
        message: 'return_before_appointment',
      });
    }
  });
export type NewTripInput = z.infer<typeof newTripSchema>;

const moment = z.iso.datetime();

export const tripSchema = z.object({
  id: idSchema,
  number: z.int(),
  status: tripStatusSchema,
  serviceDate: z.iso.date(),
  memberId: idSchema,
  memberName: z.string(),
  memberPhone: z.string().nullable(),
  memberAlert: z.string().nullable(),
  pickupAt: moment.nullable(),
  pickupUntil: moment.nullable(),
  appointmentAt: moment.nullable(),
  pickupLabel: z.string().nullable(),
  pickupAddress: z.string(),
  dropoffLabel: z.string().nullable(),
  dropoffAddress: z.string(),
  levelOfService: z.string(),
  escorts: z.int(),
  careAttendants: z.int(),
  payerName: z.string().nullable(),
  runId: idSchema.nullable(),
  runName: z.string().nullable(),
});
export type Trip = z.infer<typeof tripSchema>;

export const tripEventSchema = z.object({
  id: idSchema,
  fromStatus: tripStatusSchema.nullable(),
  toStatus: tripStatusSchema,
  actorName: z.string(),
  note: z.string().nullable(),
  createdAt: moment,
});
export type TripEvent = z.infer<typeof tripEventSchema>;

/** One opened trip: everything for the form, with its history. */
export const openedTripSchema = z.object({
  trip: tripSchema,
  input: z.object({
    memberId: idSchema,
    serviceDate: z.iso.date(),
    willCall: z.boolean(),
    pickupTime: z.string().nullable(),
    windowMinutes: z.int().nullable(),
    appointmentTime: z.string().nullable(),
    pickupFacilityId: idSchema.nullable(),
    pickupLabel: z.string().nullable(),
    pickupAddress: z.string(),
    dropoffFacilityId: idSchema.nullable(),
    dropoffLabel: z.string().nullable(),
    dropoffAddress: z.string(),
    levelOfServiceId: idSchema,
    payerId: idSchema.nullable(),
    authorizationId: idSchema.nullable(),
    escorts: z.int(),
    careAttendants: z.int(),
    notes: z.string().nullable(),
  }),
  names: z.record(z.string(), z.string()),
  events: z.array(tripEventSchema),
});
export type OpenedTrip = z.infer<typeof openedTripSchema>;

export const tripQuerySchema = z.object({
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  status: tripStatusSchema.optional(),
  search: z.string().trim().max(80).optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
});
export type TripQuery = z.infer<typeof tripQuerySchema>;

export const tripPageSchema = z.object({
  items: z.array(tripSchema),
  total: z.int(),
  pageSize: z.int(),
});
export type TripPage = z.infer<typeof tripPageSchema>;

export const tripStepSchema = z
  .object({
    /** What the person saw. The step is refused if somebody was faster. */
    from: tripStatusSchema,
    to: tripStatusSchema,
    /** Pickup time, only when a will-call is ready. */
    pickupTime: optionalTime,
    noShowReasonId: optionalReference,
    note: optionalText(300),
  })
  .superRefine(({ from, to, pickupTime, noShowReasonId }, context) => {
    if (from === 'WILL_CALL' && to === 'SCHEDULED' && pickupTime === null) {
      context.addIssue({ code: 'custom', path: ['pickupTime'], message: 'invalid_type' });
    }
    if (to === 'NO_SHOW' && noShowReasonId === null) {
      context.addIssue({ code: 'custom', path: ['noShowReasonId'], message: 'invalid_type' });
    }
  });
export type TripStep = z.infer<typeof tripStepSchema>;

/** `null` takes the trip off its run. */
export const assignTripSchema = z.object({ runId: idSchema.nullable() });

export const boardQuerySchema = z.object({ date: z.iso.date() });

export const boardRunSchema = z.object({
  id: idSchema,
  name: z.string(),
  status: z.string(),
  startTime: z.string(),
  endTime: z.string(),
  driverName: z.string().nullable(),
  driverPhone: z.string().nullable(),
  vehicleName: z.string().nullable(),
  warnings: z.array(z.string()),
  trips: z.array(tripSchema),
});
export type BoardRun = z.infer<typeof boardRunSchema>;

export const boardSchema = z.object({
  runs: z.array(boardRunSchema),
  unassigned: z.array(tripSchema),
  willCalls: z.array(tripSchema),
  /** Minutes after the window when a trip counts as late. */
  onTimeToleranceMinutes: z.int(),
});
export type Board = z.infer<typeof boardSchema>;
