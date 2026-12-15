import { daysOf, MOST_REPORT_DAYS, REVENUE_GROUPS } from '@armoosa/domain';
import { z } from 'zod';
import { date, inOrder } from './records/fields.js';

export const reportQuerySchema = z
  .object({
    from: date,
    to: date,
    /** Only for the revenue report. */
    groupBy: z.enum(REVENUE_GROUPS).default('payer'),
    /** Every row, for the Excel file. The page shows only the first ones. */
    all: z.stringbool().default(false),
  })
  .refine(({ from, to }) => inOrder(from, to), { path: ['to'], message: 'end_before_start' })
  .refine(({ from, to }) => daysOf(from, to) <= MOST_REPORT_DAYS, {
    path: ['to'],
    message: 'period_too_long',
  });
export type ReportQuery = z.infer<typeof reportQuerySchema>;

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
] as const;
export type ReportColumnName = (typeof REPORT_COLUMNS)[number];

const cellSchema = z.union([z.string(), z.number(), z.boolean(), z.null()]);
export type ReportCell = z.infer<typeof cellSchema>;

export const reportSchema = z.object({
  columns: z.array(z.object({ name: z.enum(REPORT_COLUMNS), type: z.enum(REPORT_CELL_TYPES) })),
  rows: z.array(z.array(cellSchema)),
  /** One value for each column, over all rows. */
  totals: z.array(cellSchema).nullable(),
  /** All rows, also those that are not in this answer. */
  count: z.int(),
  /** Finished trips that are not in the revenue yet. `null` when no money is shown. */
  withoutPrice: z.int().nullable(),
});
export type Report = z.infer<typeof reportSchema>;
