import type { Permission } from './permissions.js';

interface ReportDefinition {
  /** Needed on top of `reports:view`, so a report never shows more than the other pages do. */
  readonly permission: Permission;
  /** A directory shows how things are now, so it has no period. */
  readonly hasPeriod: boolean;
}

export const REPORTS = {
  trips: { permission: 'trips:view', hasPeriod: true },
  notPerformed: { permission: 'trips:view', hasPeriod: true },
  runs: { permission: 'runs:view', hasPeriod: true },
  drivers: { permission: 'drivers:view', hasPeriod: true },
  revenue: { permission: 'invoices:view', hasPeriod: true },
  vehicles: { permission: 'vehicles:view', hasPeriod: false },
  members: { permission: 'members:view', hasPeriod: false },
} as const satisfies Record<string, ReportDefinition>;

export type ReportName = keyof typeof REPORTS;
export const REPORT_NAMES = Object.keys(REPORTS) as [ReportName, ...ReportName[]];

/** One quarter. Keeps a report fast and its Excel file small enough to open. */
export const MOST_REPORT_DAYS = 92;

export const REVENUE_GROUPS = ['payer', 'levelOfService', 'day'] as const;
export type RevenueGroup = (typeof REVENUE_GROUPS)[number];

/** Days of a period. The first and the last one both count. */
export const daysOf = (from: string, to: string): number =>
  Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1;

/** Planned length of a run. A run that ends before it starts ends on the next day. */
export function runHours(startTime: string, endTime: string): number {
  const [start, end] = [startTime, endTime].map((time) => {
    const [hours = 0, minutes = 0] = time.split(':').map(Number);
    return hours * 60 + minutes;
  }) as [number, number];
  return (end > start ? end - start : end - start + 24 * 60) / 60;
}
