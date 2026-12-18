import type { Permission } from './permissions.js';

interface ReportDefinition {
  /** Needed on top of `reports:view`, so a report never shows more than the other pages do. */
  readonly permission: Permission;
  /** A directory shows how things are now, so it has no period. */
  readonly hasPeriod: boolean;
  readonly filters: readonly ReportFilter[];
}

/** What a report can be narrowed to. A run is a name, because it repeats on many days. */
export const REPORT_FILTERS = [
  'run',
  'driverId',
  'vehicleId',
  'payerId',
  'levelOfServiceId',
  'status',
] as const;
export type ReportFilter = (typeof REPORT_FILTERS)[number];

const DIRECTORY = ['status'] as const;
const ROAD = ['run', 'driverId', 'vehicleId'] as const;
const RIDE = [...ROAD, 'payerId', 'levelOfServiceId'] as const;

export const REPORTS = {
  trips: { permission: 'trips:view', hasPeriod: true, filters: REPORT_FILTERS },
  notPerformed: { permission: 'trips:view', hasPeriod: true, filters: REPORT_FILTERS },
  onTime: { permission: 'trips:view', hasPeriod: true, filters: REPORT_FILTERS },
  lateTrips: { permission: 'trips:view', hasPeriod: true, filters: REPORT_FILTERS },
  runs: { permission: 'runs:view', hasPeriod: true, filters: [...ROAD, 'status'] },
  drivers: { permission: 'drivers:view', hasPeriod: true, filters: ['driverId', 'vehicleId'] },
  speed: { permission: 'drivers:view', hasPeriod: true, filters: ROAD },
  revenue: { permission: 'invoices:view', hasPeriod: true, filters: RIDE },
  unpaid: { permission: 'invoices:view', hasPeriod: false, filters: [] },
  vehicles: { permission: 'vehicles:view', hasPeriod: false, filters: DIRECTORY },
  members: {
    permission: 'members:view',
    hasPeriod: false,
    filters: ['payerId', 'levelOfServiceId', 'status'],
  },
  adjustments: { permission: 'trips:view', hasPeriod: true, filters: [] },
} as const satisfies Record<string, ReportDefinition>;

export type ReportName = keyof typeof REPORTS;
export const REPORT_NAMES = Object.keys(REPORTS) as [ReportName, ...ReportName[]];

/**
 * Figures that a person can correct by hand, and the highest value that is not a typing mistake.
 * A report shows the corrected figure next to the calculated one. Invoices do not use it.
 */
export const ADJUSTABLE_FIGURES = {
  trips: { loadedMiles: 2000, deadheadMiles: 2000, revenue: 100_000 },
  runs: { plannedHours: 48 },
} as const;
export type AdjustableReport = keyof typeof ADJUSTABLE_FIGURES;
export const FIGURES = ['loadedMiles', 'deadheadMiles', 'revenue', 'plannedHours'] as const;
export type Figure = (typeof FIGURES)[number];

/** `undefined` when this report does not have the figure. */
export const highestValue = (report: AdjustableReport, figure: Figure): number | undefined =>
  (ADJUSTABLE_FIGURES[report] as Partial<Record<Figure, number>>)[figure];

/** One quarter. Keeps a report fast and its Excel file small enough to open. */
export const MOST_REPORT_DAYS = 92;

/** What the rows of these reports stand for. */
export const REPORT_GROUPS = ['payer', 'driver', 'levelOfService', 'day'] as const;
export type ReportGroup = (typeof REPORT_GROUPS)[number];
export const GROUPED_REPORTS: readonly ReportName[] = ['onTime', 'revenue'];

/** Days of a period. The first and the last one both count. */
export const daysOf = (from: string, to: string): number =>
  Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1;

/** A claim has no day for paying, so it counts as late this many days after it was sent. */
export const CLAIM_DUE_DAYS = 30;

/** How long money is late. The names are also the columns of the report. */
export const DEBT_AGES = ['notDue', 'late30', 'late60', 'late90', 'lateMore'] as const;
export type DebtAge = (typeof DEBT_AGES)[number];

/** On the last day for paying, an invoice is not late yet. */
export function debtAge(dueOn: string, today: string): DebtAge {
  const days = daysOf(dueOn, today) - 1;
  if (days <= 0) return 'notDue';
  if (days <= 30) return 'late30';
  if (days <= 60) return 'late60';
  return days <= 90 ? 'late90' : 'lateMore';
}

/** Planned length of a run. A run that ends before it starts ends on the next day. */
export function runHours(startTime: string, endTime: string): number {
  const [start, end] = [startTime, endTime].map((time) => {
    const [hours = 0, minutes = 0] = time.split(':').map(Number);
    return hours * 60 + minutes;
  }) as [number, number];
  return (end > start ? end - start : end - start + 24 * 60) / 60;
}
