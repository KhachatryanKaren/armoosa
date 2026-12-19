import { FINISHED_STATUSES, isOdometerTooLow, TRIP_STATUSES } from '@armoosa/domain';
import { z } from 'zod';
import { idSchema, optionalTextSchema as optionalText, textSchema as text } from './common.js';
import { problemSchema } from './problems.js';
import {
  clockTime,
  date,
  optionalDayTime,
  optionalMiles,
  optionalOdometer,
  optionalReference,
  optionalTime,
  pastDate,
} from './records/fields.js';
import { checkAppointment, checkReturn, RETURN_TRIPS, rideFields } from './records/ride.js';
import { signatureSchema } from './signatures.js';

export const tripStatusSchema = z.enum(TRIP_STATUSES);

export const MAX_STOPS = 5;

/** A place between pickup and drop-off, for the same passenger. The order of the list counts. */
const stopSchema = z.object({
  facilityId: optionalReference,
  label: optionalText(60),
  address: text(300),
});
export type TripStop = z.infer<typeof stopSchema>;

export const tripFields = z.object({
  ...rideFields,
  /** The number that a broker or another payer gave to this trip. */
  payerTripNumber: optionalText(40),
  /** Miles that the payer counts for this trip. */
  payerMiles: optionalMiles,
  stops: z.array(stopSchema).max(MAX_STOPS),
  serviceDate: date,
  /** The clinic calls when the passenger is ready, so there is no pickup time yet. */
  willCall: z.boolean(),
  pickupTime: optionalTime,
});

type TripTimes = Pick<z.infer<typeof tripFields>, 'willCall' | 'pickupTime' | 'appointmentTime'>;

export function checkTripTimes(trip: TripTimes, context: z.RefinementCtx): void {
  if (!trip.willCall && trip.pickupTime === null) {
    context.addIssue({ code: 'custom', path: ['pickupTime'], message: 'invalid_type' });
  }
  checkAppointment(trip, context);
}

/** What a passenger brings to the form of a trip. Everything else about the person stays out. */
export const passengerRideSchema = z.object({
  street: z.string().nullable(),
  unit: z.string().nullable(),
  city: z.string().nullable(),
  state: z.string().nullable(),
  zip: z.string().nullable(),
  levelOfServiceId: idSchema.nullable(),
  payerId: idSchema.nullable(),
  escorts: z.int(),
  careAttendants: z.int(),
  /** Readable names of the two records. */
  names: z.record(z.string(), z.string()),
});
export type PassengerRide = z.infer<typeof passengerRideSchema>;

export const coverageQuerySchema = z.object({ payerId: idSchema, day: z.iso.date() });
export type CoverageQuery = z.infer<typeof coverageQuerySchema>;

/** What the payer wants for a trip of a passenger on a day. */
export const coverageSchema = z.object({
  needsAuthorization: z.boolean(),
  /** Authorizations that are valid on that day and have trips left. */
  authorizations: z.array(z.object({ id: idSchema, number: z.string() })),
});
export type Coverage = z.infer<typeof coverageSchema>;

export const tripInputSchema = tripFields.superRefine(checkTripTimes);
export type TripInput = z.infer<typeof tripInputSchema>;

export const newTripSchema = tripFields
  .extend({
    /** Also creates the way back, with the two addresses exchanged and no stops. */
    returnTrip: z.enum(RETURN_TRIPS),
    returnTime: optionalTime,
  })
  .superRefine((trip, context) => {
    checkTripTimes(trip, context);
    checkReturn(trip, context);
  });
export type NewTripInput = z.infer<typeof newTripSchema>;

const checkOdometers = (
  trip: { pickupOdometer: number | null; dropoffOdometer: number | null },
  context: z.RefinementCtx,
) => {
  if (isOdometerTooLow(trip.pickupOdometer, trip.dropoffOdometer)) {
    context.addIssue({ code: 'custom', path: ['dropoffOdometer'], message: 'odometer_too_low' });
  }
};

/** A ride that was done outside the system. It is saved as completed. */
export const outsideTripSchema = tripFields
  .omit({ willCall: true, windowMinutes: true })
  .extend({
    serviceDate: pastDate,
    pickupTime: clockTime,
    dropoffTime: clockTime,
    driverId: optionalReference,
    vehicleId: optionalReference,
    pickupOdometer: optionalOdometer,
    dropoffOdometer: optionalOdometer,
    /** For example that the passenger has signed on paper. */
    unsignedReason: optionalText(300),
  })
  .superRefine((trip, context) => {
    checkAppointment(trip, context);
    checkOdometers(trip, context);
    if (trip.dropoffTime <= trip.pickupTime) {
      context.addIssue({
        code: 'custom',
        path: ['dropoffTime'],
        message: 'dropoff_before_pickup',
      });
    }
  });
export type OutsideTripInput = z.infer<typeof outsideTripSchema>;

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
  stops: z.array(z.object({ label: z.string().nullable(), address: z.string() })),
  levelOfService: z.string(),
  escorts: z.int(),
  careAttendants: z.int(),
  payerName: z.string().nullable(),
  payerTripNumber: z.string().nullable(),
  payerMiles: z.string().nullable(),
  runId: idSchema.nullable(),
  runName: z.string().nullable(),
  /** The repeating plan that created this trip. */
  standingOrderId: idSchema.nullable(),
  /** Done outside the system and written down afterwards. */
  isOutside: z.boolean(),
  /** Changed after it was finished. */
  isCorrected: z.boolean(),
  /** Responsible for this trip. Empty: those of its driver. */
  dispatcherIds: z.array(idSchema),
});
export type Trip = z.infer<typeof tripSchema>;

export const tripEventSchema = z.object({
  id: idSchema,
  fromStatus: tripStatusSchema.nullable(),
  toStatus: tripStatusSchema,
  actorName: z.string(),
  note: z.string().nullable(),
  /** When it happened. The driver app can send a step later. */
  at: moment,
  /** Where the phone of the driver was. */
  location: z.object({ latitude: z.number(), longitude: z.number() }).nullable(),
});
export type TripEvent = z.infer<typeof tripEventSchema>;

/** One opened trip: everything for the form, with its history. */
export const openedTripSchema = z.object({
  trip: tripSchema,
  /** When it was last saved. A correction is refused if somebody was faster. */
  version: moment,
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
    stops: z.array(
      z.object({
        facilityId: idSchema.nullable(),
        label: z.string().nullable(),
        address: z.string(),
      }),
    ),
    levelOfServiceId: idSchema,
    payerId: idSchema.nullable(),
    authorizationId: idSchema.nullable(),
    payerTripNumber: z.string().nullable(),
    payerMiles: z.string().nullable(),
    escorts: z.int(),
    careAttendants: z.int(),
    notes: z.string().nullable(),
  }),
  names: z.record(z.string(), z.string()),
  /** The payer pays only with an authorization. */
  needsAuthorization: z.boolean(),
  /** What really happened. Empty until the trip gets there. */
  done: z.object({
    driverId: idSchema.nullable(),
    driverName: z.string().nullable(),
    vehicleId: idSchema.nullable(),
    vehicleName: z.string().nullable(),
    pickedUpAt: moment.nullable(),
    droppedOffAt: moment.nullable(),
    pickupOdometer: z.int().nullable(),
    dropoffOdometer: z.int().nullable(),
    /** Why nobody signed. */
    unsignedReason: z.string().nullable(),
    noShowReasonId: idSchema.nullable(),
    noShowReason: z.string().nullable(),
  }),
  /** Responsible for the driver of its run. */
  signatures: z.array(signatureSchema.extend({ signedAt: moment })),
  driverDispatcherIds: z.array(idSchema),
  /** The person has the right, and the company allows it. */
  canCorrect: z.boolean(),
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

/** Changes how a finished trip ended. The old status stays in the history. */
export const correctTripSchema = z
  .object({
    from: tripStatusSchema,
    to: z.enum(FINISHED_STATUSES),
    noShowReasonId: optionalReference,
    reason: text(300),
  })
  .superRefine(({ to, noShowReasonId }, context) => {
    if (to === 'NO_SHOW' && noShowReasonId === null) {
      context.addIssue({ code: 'custom', path: ['noShowReasonId'], message: 'invalid_type' });
    }
  });
export type CorrectTripInput = z.infer<typeof correctTripSchema>;

/**
 * Changes the details of a finished trip. The passenger, the day and the planned times stay: a
 * trip is late or on time compared to its plan.
 */
export const correctDetailsSchema = tripFields
  .omit({
    memberId: true,
    serviceDate: true,
    willCall: true,
    pickupTime: true,
    windowMinutes: true,
    appointmentTime: true,
  })
  .extend({
    /** What the person saw, from the opened trip. */
    version: moment,
    /** Real times, used only for a completed trip. */
    pickedUpAt: optionalDayTime,
    droppedOffAt: optionalDayTime,
    pickupOdometer: optionalOdometer,
    dropoffOdometer: optionalOdometer,
    unsignedReason: optionalText(300),
    /** Who did it, used only when somebody drove there. */
    driverId: optionalReference,
    vehicleId: optionalReference,
    /** Used only for a no-show. */
    noShowReasonId: optionalReference,
    reason: text(300),
  })
  .superRefine(checkOdometers);
export type CorrectDetailsInput = z.infer<typeof correctDetailsSchema>;

/** Another driver or vehicle for the rest of the day. */
export const changeRunSchema = z.object({
  driverId: optionalReference,
  vehicleId: optionalReference,
  reason: text(300),
});
export type ChangeRunInput = z.infer<typeof changeRunSchema>;

/** `null` takes the trip off its run. */
export const assignTripSchema = z.object({ runId: idSchema.nullable() });

export const boardQuerySchema = z.object({ date: z.iso.date() });

/** Trips of one day that wait for a run, with the run that fits best. */
export const runSuggestionsSchema = z.object({
  items: z.array(
    z.object({
      tripId: idSchema,
      runId: idSchema.nullable(),
      reason: z.enum(['shared', 'same_passenger', 'near', 'free']).nullable(),
      /** Why the trip cannot be on any run now, for example a missing authorization. */
      problem: z.string().nullable(),
    }),
  ),
});
export type RunSuggestions = z.infer<typeof runSuggestionsSchema>;

export const MAX_TRIPS_AT_ONCE = 200;

const isEachOnce = (items: readonly { readonly tripId: string }[]) =>
  new Set(items.map(({ tripId }) => tripId)).size === items.length;

/** One refused trip does not stop the others. */
const refusedTripsSchema = z.array(z.object({ tripId: idSchema, problem: z.string() }));

export const assignManySchema = z.object({
  items: z
    .array(z.object({ tripId: idSchema, runId: idSchema }))
    .min(1)
    .max(MAX_TRIPS_AT_ONCE)
    .refine(isEachOnce, { message: 'invalid' }),
});
export type AssignManyInput = z.infer<typeof assignManySchema>;

export const assignedManySchema = z.object({ assigned: z.int(), refused: refusedTripsSchema });
export type AssignedMany = z.infer<typeof assignedManySchema>;

export const cancelManySchema = z.object({
  /** `from` is what the person saw. A trip that somebody has changed since then stays. */
  items: z
    .array(z.object({ tripId: idSchema, from: tripStatusSchema }))
    .min(1)
    .max(MAX_TRIPS_AT_ONCE)
    .refine(isEachOnce, { message: 'invalid' }),
  note: optionalText(300),
});
export type CancelManyInput = z.infer<typeof cancelManySchema>;

export const cancelledManySchema = z.object({ cancelled: z.int(), refused: refusedTripsSchema });
export type CancelledMany = z.infer<typeof cancelledManySchema>;

export const boardRunSchema = z.object({
  id: idSchema,
  name: z.string(),
  status: z.string(),
  startTime: z.string(),
  endTime: z.string(),
  breaks: z.array(z.string()),
  unitNumber: z.string().nullable(),
  driverId: idSchema.nullable(),
  driverName: z.string().nullable(),
  driverPhone: z.string().nullable(),
  /** Responsible for the driver. */
  dispatcherIds: z.array(idSchema),
  vehicleId: idSchema.nullable(),
  vehicleName: z.string().nullable(),
  warnings: z.array(z.string()),
  /** Still open, the most serious first. */
  problems: z.array(problemSchema),
  trips: z.array(tripSchema),
  /**
   * Set while the driver has not read the plan of today, or its last change. `readAt` is the
   * last time they read it.
   */
  unread: z.object({ readAt: moment.nullable() }).nullable(),
  /** Set while the driver is on shift. */
  shift: z
    .object({
      startedMinutesAgo: z.int(),
      /** The last one from the phone, if there is any. */
      position: z
        .object({
          latitude: z.number(),
          longitude: z.number(),
          accuracy: z.number(),
          minutesAgo: z.int(),
        })
        .nullable(),
    })
    .nullable(),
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
