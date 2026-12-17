import { daysOf, LOG_GAPS, MOST_LOG_DAYS, SIGNERS } from '@armoosa/domain';
import { z } from 'zod';
import { idSchema } from './common.js';
import { date, inOrder } from './records/fields.js';
import { tripStatusSchema } from './trips.js';

export const tripLogQuerySchema = z
  .object({ from: date, to: date })
  .refine(({ from, to }) => inOrder(from, to), { path: ['to'], message: 'end_before_start' })
  .refine(({ from, to }) => daysOf(from, to) <= MOST_LOG_DAYS, {
    path: ['to'],
    message: 'log_too_long',
  });
export type TripLogQuery = z.infer<typeof tripLogQuerySchema>;

const moment = z.iso.datetime();
const odometer = z.int().nullable();
const placeSchema = z.object({ label: z.string().nullable(), address: z.string() });

export const logTripSchema = z.object({
  id: idSchema,
  number: z.int(),
  status: tripStatusSchema,
  payerId: idSchema.nullable(),
  payerName: z.string().nullable(),
  payerTripNumber: z.string().nullable(),
  memberName: z.string(),
  memberNumber: z.string().nullable(),
  levelOfService: z.string(),
  escorts: z.int(),
  careAttendants: z.int(),
  plannedAt: moment.nullable(),
  pickup: placeSchema,
  stops: z.array(placeSchema),
  dropoff: placeSchema,
  arrivedAt: moment.nullable(),
  pickedUpAt: moment.nullable(),
  droppedOffAt: moment.nullable(),
  pickupOdometer: odometer,
  dropoffOdometer: odometer,
  noShowReason: z.string().nullable(),
  cancelledAt: moment.nullable(),
  cancelNote: z.string().nullable(),
  signature: z
    .object({ signer: z.enum(SIGNERS), name: z.string(), drawing: z.string() })
    .nullable(),
  unsignedReason: z.string().nullable(),
  isOutside: z.boolean(),
  isCorrected: z.boolean(),
  gaps: z.array(z.enum(LOG_GAPS)),
});
export type LogTrip = z.infer<typeof logTripSchema>;

/** One sheet: the trips of one driver with one vehicle on one run. */
export const logSheetSchema = z.object({
  id: z.string(),
  serviceDate: z.iso.date(),
  runName: z.string().nullable(),
  driverId: idSchema.nullable(),
  driverName: z.string().nullable(),
  vehicle: z
    .object({ number: z.string(), plate: z.string().nullable(), vin: z.string().nullable() })
    .nullable(),
  /** Planned for the run. Their names are written by hand. */
  attendants: z.int(),
  shift: z
    .object({
      startedAt: moment,
      endedAt: moment.nullable(),
      startOdometer: odometer,
      endOdometer: odometer,
      /** Of the driver. */
      signature: z.string().nullable(),
    })
    .nullable(),
  trips: z.array(logTripSchema),
});
export type LogSheet = z.infer<typeof logSheetSchema>;

export const tripLogSchema = z.object({
  company: z.object({
    name: z.string(),
    address: z.string().nullable(),
    phone: z.string().nullable(),
    npi: z.string().nullable(),
  }),
  /** The setting of the company. */
  asksOdometer: z.boolean(),
  sheets: z.array(logSheetSchema),
});
export type TripLog = z.infer<typeof tripLogSchema>;
