import {
  daysOf,
  FIGURES,
  highestValue,
  MOST_REPORT_DAYS,
  REPORT_GROUPS,
  TRIP_STATUSES,
  type ReportName,
} from '@armoosa/domain';
import { z } from 'zod';
import { idSchema, textSchema } from './common.js';
import { date, inOrder, money } from './records/fields.js';
import { memberSchema, runSchema, vehicleSchema } from './records/schemas.js';

export const reportQuerySchema = z
  .object({
    from: date,
    to: date,
    /** Only for `GROUPED_REPORTS`. */
    groupBy: z.enum(REPORT_GROUPS).default('payer'),
    run: z.string().max(60).optional(),
    driverId: idSchema.optional(),
    vehicleId: idSchema.optional(),
    payerId: idSchema.optional(),
    levelOfServiceId: idSchema.optional(),
    /** One of `REPORT_STATUSES`. */
    status: z.string().max(30).optional(),
    /** Every row, for the Excel file. The page shows only the first ones. */
    all: z.stringbool().default(false),
  })
  .refine(({ from, to }) => inOrder(from, to), { path: ['to'], message: 'end_before_start' })
  .refine(({ from, to }) => daysOf(from, to) <= MOST_REPORT_DAYS, {
    path: ['to'],
    message: 'period_too_long',
  });
export type ReportQuery = z.infer<typeof reportQuerySchema>;

const DONE = ['COMPLETED', 'NO_SHOW'] as const;
/** What the status of a row can be, for reports with that filter. */
export const REPORT_STATUSES: Readonly<Partial<Record<ReportName, readonly string[]>>> = {
  trips: TRIP_STATUSES,
  notPerformed: ['NO_SHOW', 'CANCELLED', 'LATE_CANCEL'],
  onTime: DONE,
  lateTrips: DONE,
  runs: runSchema.shape.status.options,
  vehicles: vehicleSchema.shape.status.options,
  members: memberSchema.shape.status.options,
};

/** Names of the runs in a period, for the filter. */
export const runNamesSchema = z.array(z.string());

/** How a value is written on the page and in the Excel file. */
export const REPORT_CELL_TYPES = [
  'text',
  /** Without separators, such as a trip number or a year. */
  'plainNumber',
  'number',
  /** Two decimals, as text. */
  'decimal',
  'money',
  'day',
  /** A moment, shown on the clock of the company. */
  'moment',
  'clock',
  'yesNo',
  /** A fixed value with a translated name, such as a status. */
  'choice',
  'tripStatus',
  'notBilled',
  'figure',
] as const;
export type ReportCellType = (typeof REPORT_CELL_TYPES)[number];

export const REPORT_COLUMNS = [
  'tripNumber',
  'day',
  'passenger',
  'status',
  'payer',
  'levelOfService',
  'from',
  'to',
  'plannedPickup',
  'pickedUpAt',
  'droppedOffAt',
  'driver',
  'vehicle',
  'run',
  'loadedMiles',
  'deadheadMiles',
  'price',
  'isOutside',
  'isCorrected',
  'reason',
  'arrivedAt',
  'arrivalBy',
  'waitMinutes',
  'markedBy',
  'notBilled',
  'start',
  'end',
  'plannedHours',
  'trips',
  'completed',
  'notPerformed',
  'noShows',
  'cancelled',
  'lateCancels',
  'withoutPrice',
  'revenue',
  'revenuePerMile',
  'runs',
  'fleetNumber',
  'plate',
  'make',
  'model',
  'year',
  'vin',
  'group',
  'garage',
  'ambulatorySeats',
  'wheelchairPositions',
  'stretcherPositions',
  'hasLift',
  'fuelType',
  'odometer',
  'insuranceExpiresOn',
  'registrationExpiresOn',
  'inspectionDueOn',
  'lastName',
  'firstName',
  'memberNumber',
  'birthDate',
  'phone',
  'mobile',
  'street',
  'city',
  'state',
  'zip',
  'policyNumber',
  'loadedMilesAdjusted',
  'deadheadMilesAdjusted',
  'priceAdjusted',
  'revenueAdjusted',
  'revenuePerMileAdjusted',
  'plannedHoursAdjusted',
  'adjustedItem',
  'figure',
  'calculated',
  'adjusted',
  'adjustedBy',
  'adjustedAt',
  'reversedBy',
  'reversedAt',
  'reversalReason',
  'owed',
  'notDue',
  'late30',
  'late60',
  'late90',
  'lateMore',
  'refusedClaims',
  'toBill',
  'topSpeed',
  'speedLimit',
  'fastPositions',
  'pickups',
  'onTime',
  'late',
  'onTimeShare',
  'averageDelay',
  'appointments',
  'lateArrivals',
  'withoutTime',
  'pickupDelay',
  'appointmentAt',
  'appointmentDelay',
] as const;
export type ReportColumnName = (typeof REPORT_COLUMNS)[number];

const cellSchema = z.union([z.string(), z.number(), z.boolean(), z.null()]);
export type ReportCell = z.infer<typeof cellSchema>;

export const reportSchema = z.object({
  columns: z.array(z.object({ name: z.enum(REPORT_COLUMNS), type: z.enum(REPORT_CELL_TYPES) })),
  rows: z.array(z.array(cellSchema)),
  /** The trip or run of each row, when its figures can be adjusted. */
  keys: z.array(idSchema).nullable(),
  /** One value for each column, over all rows. */
  totals: z.array(cellSchema).nullable(),
  /** All rows, also those that are not in this answer. */
  count: z.int(),
  /** The most important figures over all rows. Corrected ones where there are any. */
  cards: z.array(
    z.object({ name: z.enum(REPORT_COLUMNS), type: z.enum(REPORT_CELL_TYPES), value: cellSchema }),
  ),
  /** Finished trips that are not in the revenue yet. `null` when no money is shown. */
  withoutPrice: z.int().nullable(),
});
export type Report = z.infer<typeof reportSchema>;

export const adjustableSchema = z.array(
  z.object({
    figure: z.enum(FIGURES),
    /** `null` for a trip without a checked price. */
    calculated: z.string().nullable(),
    adjustment: z
      .object({
        id: idSchema,
        value: z.string(),
        reason: z.string(),
        savedBy: z.string(),
        savedAt: z.iso.datetime(),
      })
      .nullable(),
  }),
);
export type Adjustable = z.infer<typeof adjustableSchema>;

export const newAdjustmentSchema = z
  .object({
    report: z.enum(['trips', 'runs']),
    /** The trip or the run. */
    targetId: idSchema,
    figure: z.enum(FIGURES),
    /** The right value, not the difference. */
    value: money,
    reason: textSchema(300),
  })
  .refine(({ report, figure }) => highestValue(report, figure) !== undefined, {
    path: ['figure'],
    message: 'invalid_value',
  })
  .refine(({ report, figure, value }) => Number(value) <= (highestValue(report, figure) ?? 0), {
    path: ['value'],
    message: 'too_big',
  });
export type NewAdjustmentInput = z.infer<typeof newAdjustmentSchema>;
