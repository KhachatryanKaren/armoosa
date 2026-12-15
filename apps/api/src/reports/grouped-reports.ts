import type { Report } from '@armoosa/contracts';
import type { Prisma } from '@armoosa/database';
import { isCharged, runHours, type RevenueGroup } from '@armoosa/domain';
import { personName, vehicleName } from '../trips/trip-data.js';
import { dayOf, inPeriod, toReport, type Column, type ReportContext } from './table.js';

const TRIP_SELECT = {
  status: true,
  serviceDate: true,
  runId: true,
  driverId: true,
  payer: { select: { id: true, name: true } },
  levelOfService: { select: { id: true, name: true } },
  charge: {
    select: {
      total: true,
      loadedMiles: true,
      deadheadMiles: true,
      isOutdated: true,
      currency: true,
    },
  },
} as const satisfies Prisma.TripSelect;
type TripRow = Prisma.TripGetPayload<{ select: typeof TRIP_SELECT }>;

/** Only what the sums need, so a quarter of a busy company is still quick. */
const tripsOf = (context: ReportContext): Promise<TripRow[]> =>
  context.tx.trip.findMany({ where: inPeriod(context), select: TRIP_SELECT });

/** Miles and money are counted in hundredths, because whole numbers add exactly. */
interface Sums {
  trips: number;
  completed: number;
  noShows: number;
  cancelled: number;
  withoutPrice: number;
  loaded: number;
  deadhead: number;
  revenue: number;
}
const hundredths = (value: { toString(): string }) => Math.round(Number(value) * 100);
const toText = (value: number) => (value / 100).toFixed(2);

function sumOf(trips: readonly TripRow[], currency: string): Sums {
  const sums: Sums = {
    trips: trips.length,
    completed: 0,
    noShows: 0,
    cancelled: 0,
    withoutPrice: 0,
    loaded: 0,
    deadhead: 0,
    revenue: 0,
  };
  for (const { status, charge } of trips) {
    sums.completed += Number(status === 'COMPLETED');
    sums.noShows += Number(status === 'NO_SHOW');
    sums.cancelled += Number(status === 'CANCELLED' || status === 'LATE_CANCEL');
    if (charge !== null && !charge.isOutdated && charge.currency === currency) {
      sums.loaded += hundredths(charge.loadedMiles);
      sums.deadhead += hundredths(charge.deadheadMiles);
      sums.revenue += hundredths(charge.total);
    } else if (isCharged(status)) {
      sums.withoutPrice += 1;
    }
  }
  return sums;
}

function groupBy<Key>(
  trips: readonly TripRow[],
  keyOf: (trip: TripRow) => Key,
): Map<Key, TripRow[]> {
  const groups = new Map<Key, TripRow[]>();
  for (const trip of trips) {
    const key = keyOf(trip);
    const group = groups.get(key);
    if (group === undefined) {
      groups.set(key, [trip]);
    } else {
      group.push(trip);
    }
  }
  return groups;
}

const perUnit = (revenue: number, units: number): string | null =>
  units === 0 ? null : (revenue / units).toFixed(2);

type SumName = 'trips' | 'completed' | 'noShows' | 'cancelled' | 'withoutPrice';
interface Summed {
  readonly sums: Sums;
}

const countColumn = (name: SumName, total: Sums): Column<Summed> => ({
  name,
  type: 'number',
  value: ({ sums }) => sums[name],
  total: total[name],
});
const mileColumns = (total: Sums): Column<Summed>[] => [
  {
    name: 'loadedMiles',
    type: 'decimal',
    value: ({ sums }) => toText(sums.loaded),
    total: toText(total.loaded),
  },
  {
    name: 'deadheadMiles',
    type: 'decimal',
    value: ({ sums }) => toText(sums.deadhead),
    total: toText(total.deadhead),
  },
];
const revenueColumn = (total: Sums): Column<Summed> => ({
  name: 'revenue',
  type: 'money',
  isMoney: true,
  value: ({ sums }) => toText(sums.revenue),
  total: toText(total.revenue),
});
const perMileColumn = (total: Sums): Column<Summed> => ({
  name: 'revenuePerMile',
  type: 'money',
  isMoney: true,
  value: ({ sums }) => perUnit(sums.revenue, sums.loaded),
  total: perUnit(total.revenue, total.loaded),
});

export async function runsReport(context: ReportContext): Promise<Report> {
  const { tx, currency } = context;
  const runs = await tx.run.findMany({
    where: inPeriod(context),
    include: {
      driver: { select: { firstName: true, lastName: true } },
      vehicle: { select: { fleetNumber: true, plate: true } },
    },
    orderBy: [{ serviceDate: 'asc' }, { startTime: 'asc' }, { name: 'asc' }],
  });
  const trips = (await tripsOf(context)).filter(({ runId }) => runId !== null);
  const byRun = groupBy(trips, ({ runId }) => runId);
  const rows = runs.map((run) => ({
    run,
    hours: runHours(run.startTime, run.endTime),
    sums: sumOf(byRun.get(run.id) ?? [], currency),
  }));
  const total = sumOf(trips, currency);

  const columns: Column<(typeof rows)[number]>[] = [
    { name: 'run', type: 'text', value: ({ run }) => run.name },
    { name: 'day', type: 'day', value: ({ run }) => dayOf(run.serviceDate) },
    { name: 'status', type: 'choice', value: ({ run }) => run.status },
    { name: 'driver', type: 'text', value: ({ run }) => run.driver && personName(run.driver) },
    { name: 'vehicle', type: 'text', value: ({ run }) => run.vehicle && vehicleName(run.vehicle) },
    { name: 'start', type: 'clock', value: ({ run }) => run.startTime },
    { name: 'end', type: 'clock', value: ({ run }) => run.endTime },
    {
      name: 'plannedHours',
      type: 'decimal',
      value: ({ hours }) => hours.toFixed(2),
      total: rows.reduce((sum, { hours }) => sum + hours, 0).toFixed(2),
    },
    countColumn('trips', total),
    countColumn('completed', total),
    countColumn('noShows', total),
    countColumn('cancelled', total),
    ...mileColumns(total),
    revenueColumn(total),
  ];
  return toReport(context, columns, rows, { withoutPrice: total.withoutPrice });
}

/** Counts a trip for the person who really did it, also when the run has another driver now. */
export async function driversReport(context: ReportContext): Promise<Report> {
  const { tx, companyId, currency } = context;
  const trips = (await tripsOf(context)).filter(({ status }) => isCharged(status));
  const byDriver = groupBy(trips, ({ driverId }) => driverId);
  const runs = await tx.run.groupBy({
    by: ['driverId'],
    where: { ...inPeriod(context), status: { not: 'CANCELLED' }, driverId: { not: null } },
    _count: true,
  });
  const runsOf = new Map(runs.map(({ driverId, _count }) => [driverId, _count]));
  const drivers = await tx.driver.findMany({
    where: { companyId },
    select: { id: true, firstName: true, lastName: true },
    orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }, { id: 'asc' }],
  });
  const rows = [
    ...drivers.map((driver) => ({ id: driver.id, name: personName(driver) })),
    // Trips without a saved driver stay visible, so the total is right.
    { id: null, name: null },
  ]
    .filter(({ id }) => byDriver.has(id) || runsOf.has(id))
    .map(({ id, name }) => ({
      name,
      runs: runsOf.get(id) ?? 0,
      sums: sumOf(byDriver.get(id) ?? [], currency),
    }));
  const total = sumOf(trips, currency);

  const columns: Column<(typeof rows)[number]>[] = [
    { name: 'driver', type: 'text', value: ({ name }) => name },
    {
      name: 'runs',
      type: 'number',
      value: (row) => row.runs,
      total: rows.reduce((sum, row) => sum + row.runs, 0),
    },
    countColumn('completed', total),
    countColumn('noShows', total),
    { ...countColumn('cancelled', total), name: 'lateCancels' },
    ...mileColumns(total),
    revenueColumn(total),
    perMileColumn(total),
  ];
  return toReport(context, columns, rows, { withoutPrice: total.withoutPrice });
}

const GROUPS: Readonly<
  Record<RevenueGroup, (trip: TripRow) => { id: string; name: string } | null>
> = {
  payer: ({ payer }) => payer,
  levelOfService: ({ levelOfService }) => levelOfService,
  day: ({ serviceDate }) => {
    const day = serviceDate.toISOString().slice(0, 10);
    return { id: day, name: day };
  },
};

export async function revenueReport(context: ReportContext): Promise<Report> {
  const { query, currency } = context;
  const trips = (await tripsOf(context)).filter(({ status }) => isCharged(status));
  const group = GROUPS[query.groupBy];
  const rows = [...groupBy(trips, (trip) => group(trip)?.id ?? null).values()]
    .map((members) => ({
      name: (members[0] && group(members[0])?.name) ?? null,
      sums: sumOf(members, currency),
    }))
    .sort((one, other) => (one.name ?? '').localeCompare(other.name ?? ''));
  const total = sumOf(trips, currency);

  const columns: Column<(typeof rows)[number]>[] = [
    {
      name: query.groupBy,
      type: query.groupBy === 'day' ? 'day' : 'text',
      value: ({ name }) => name,
    },
    countColumn('trips', total),
    countColumn('withoutPrice', total),
    ...mileColumns(total),
    revenueColumn(total),
    perMileColumn(total),
  ];
  return toReport(context, columns, rows, { withoutPrice: total.withoutPrice });
}
