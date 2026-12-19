import type { Report, ReportColumnName } from '@armoosa/contracts';
import type { Prisma } from '@armoosa/database';
import { isCharged, runHours, type ReportGroup } from '@armoosa/domain';
import { personName, vehicleName } from '../trips/trip-data.js';
import { figuresOf, readAdjustments, type Adjustments } from './adjustments.js';
import {
  dayOf,
  hundredths,
  chosenRuns,
  chosenTrips,
  inPeriod,
  toReport,
  toText,
  type Column,
  type ReportContext,
} from './table.js';

/** What `groupOf` needs. */
export const GROUP_SELECT = {
  serviceDate: true,
  payer: { select: { id: true, name: true } },
  driver: { select: { id: true, firstName: true, lastName: true } },
  levelOfService: { select: { id: true, name: true } },
} as const satisfies Prisma.TripSelect;
type GroupedTrip = Prisma.TripGetPayload<{ select: typeof GROUP_SELECT }>;

const TRIP_SELECT = {
  id: true,
  status: true,
  runId: true,
  driverId: true,
  ...GROUP_SELECT,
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
const tripsOf = (
  context: ReportContext,
  where: Prisma.TripWhereInput = chosenTrips(context),
): Promise<TripRow[]> => context.tx.trip.findMany({ where, select: TRIP_SELECT });

/** Miles and money in hundredths. */
interface Amounts {
  loadedMiles: number;
  deadheadMiles: number;
  revenue: number;
}
const AMOUNTS = ['loadedMiles', 'deadheadMiles', 'revenue'] as const;

interface Sums {
  trips: number;
  completed: number;
  noShows: number;
  cancelled: number;
  withoutPrice: number;
  readonly calculated: Amounts;
  readonly adjusted: Amounts;
}

function sumOf(trips: readonly TripRow[], currency: string, adjustments: Adjustments): Sums {
  const sums: Sums = {
    trips: trips.length,
    completed: 0,
    noShows: 0,
    cancelled: 0,
    withoutPrice: 0,
    calculated: { loadedMiles: 0, deadheadMiles: 0, revenue: 0 },
    adjusted: { loadedMiles: 0, deadheadMiles: 0, revenue: 0 },
  };
  for (const { id, status, charge } of trips) {
    sums.completed += Number(status === 'COMPLETED');
    sums.noShows += Number(status === 'NO_SHOW');
    sums.cancelled += Number(status === 'CANCELLED' || status === 'LATE_CANCEL');
    const figures = figuresOf(charge, currency);
    sums.withoutPrice += Number(figures === null && isCharged(status));
    for (const figure of AMOUNTS) {
      const calculated = figures?.[figure] ?? 0;
      sums.calculated[figure] += calculated;
      sums.adjusted[figure] += adjustments.valueOf(figure, id) ?? calculated;
    }
  }
  return sums;
}

function groupBy<Trip, Key>(trips: readonly Trip[], keyOf: (trip: Trip) => Key): Map<Key, Trip[]> {
  const groups = new Map<Key, Trip[]>();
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
/** Miles and revenue, each with its corrected figure when there is one. */
function amountColumns(total: Sums, adjustments: Adjustments): Column<Summed>[] {
  return AMOUNTS.flatMap((figure) => {
    const type =
      figure === 'revenue'
        ? ({ type: 'money', isMoney: true } as const)
        : { type: 'decimal' as const };
    const columnOf = (name: ReportColumnName, kind: 'calculated' | 'adjusted') => ({
      name,
      ...type,
      value: ({ sums }: Summed) => toText(sums[kind][figure]),
      total: toText(total[kind][figure]),
    });
    return [
      columnOf(figure, 'calculated'),
      ...(adjustments.has(figure) ? [columnOf(`${figure}Adjusted`, 'adjusted')] : []),
    ];
  });
}

function perMileColumns(total: Sums, adjustments: Adjustments): Column<Summed>[] {
  const perMile = ({ revenue, loadedMiles }: Amounts) =>
    loadedMiles === 0 ? null : (revenue / loadedMiles).toFixed(2);
  const columnOf = (name: ReportColumnName, kind: 'calculated' | 'adjusted') => ({
    name,
    type: 'money' as const,
    isMoney: true as const,
    value: ({ sums }: Summed) => perMile(sums[kind]),
    total: perMile(total[kind]),
  });
  return [
    columnOf('revenuePerMile', 'calculated'),
    ...(adjustments.has('revenue') || adjustments.has('loadedMiles')
      ? [columnOf('revenuePerMileAdjusted', 'adjusted')]
      : []),
  ];
}

export async function runsReport(context: ReportContext): Promise<Report> {
  const { tx, currency } = context;
  const runs = await tx.run.findMany({
    where: chosenRuns(context),
    include: {
      driver: { select: { firstName: true, lastName: true } },
      vehicle: { select: { fleetNumber: true, plate: true } },
    },
    orderBy: [{ serviceDate: 'asc' }, { startTime: 'asc' }, { name: 'asc' }],
  });
  // The filters are for the run. A trip can have been done by another driver.
  const ofRuns = { ...inPeriod(context), run: { is: chosenRuns(context) } };
  const trips = await tripsOf(context, ofRuns);
  const adjustments = await readAdjustments(context, {
    trips: ofRuns,
    runs: chosenRuns(context),
  });
  const byRun = groupBy(trips, ({ runId }) => runId);
  const rows = runs.map((run) => ({
    run,
    hours: runHours(run.startTime, run.endTime),
    sums: sumOf(byRun.get(run.id) ?? [], currency, adjustments),
  }));
  const total = sumOf(trips, currency, adjustments);

  const plannedHours = rows.reduce((sum, { hours }) => sum + hours, 0);
  const hoursAdjusted: Column<(typeof rows)[number]> = {
    name: 'plannedHoursAdjusted',
    type: 'decimal',
    value: ({ run, hours }) =>
      toText(adjustments.valueOf('plannedHours', run.id) ?? hundredths(hours)),
    total: toText(hundredths(plannedHours) + adjustments.difference('plannedHours')),
  };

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
      total: plannedHours.toFixed(2),
    },
    ...(adjustments.has('plannedHours') ? [hoursAdjusted] : []),
    countColumn('trips', total),
    countColumn('completed', total),
    countColumn('noShows', total),
    countColumn('cancelled', total),
    ...amountColumns(total, adjustments),
  ];
  return toReport(context, columns, rows, {
    withoutPrice: total.withoutPrice,
    cards: [
      { name: 'runs', type: 'number', value: rows.length },
      'plannedHours',
      'trips',
      'revenue',
      'loadedMiles',
    ],
    keyOf: ({ run }) => run.id,
  });
}

/** Counts a trip for the person who really did it, also when the run has another driver now. */
export async function driversReport(context: ReportContext): Promise<Report> {
  const { tx, companyId, currency } = context;
  const trips = (await tripsOf(context)).filter(({ status }) => isCharged(status));
  const adjustments = await readAdjustments(context);
  const byDriver = groupBy(trips, ({ driverId }) => driverId);
  const runs = await tx.run.groupBy({
    by: ['driverId'],
    where: {
      AND: [chosenRuns(context), { status: { not: 'CANCELLED' }, driverId: { not: null } }],
    },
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
      sums: sumOf(byDriver.get(id) ?? [], currency, adjustments),
    }));
  const total = sumOf(trips, currency, adjustments);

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
    ...amountColumns(total, adjustments),
    ...perMileColumns(total, adjustments),
  ];
  return toReport(context, columns, rows, {
    withoutPrice: total.withoutPrice,
    cards: ['runs', 'completed', 'noShows', 'revenue', 'loadedMiles'],
  });
}

const GROUPS: Readonly<
  Record<ReportGroup, (trip: GroupedTrip) => { id: string; name: string } | null>
> = {
  payer: ({ payer }) => payer,
  driver: ({ driver }) => driver && { id: driver.id, name: personName(driver) },
  levelOfService: ({ levelOfService }) => levelOfService,
  day: ({ serviceDate }) => {
    const day = serviceDate.toISOString().slice(0, 10);
    return { id: day, name: day };
  },
};

/** The trips of each payer, driver, level of service or day, in the order of the names. */
export function grouped<Trip extends GroupedTrip>(trips: readonly Trip[], by: ReportGroup) {
  const group = GROUPS[by];
  return [...groupBy(trips, (trip) => group(trip)?.id ?? null).values()]
    .map((members) => ({ name: (members[0] && group(members[0])?.name) ?? null, members }))
    .sort((one, other) => (one.name ?? '').localeCompare(other.name ?? ''));
}

export const groupColumn = (by: ReportGroup): Column<{ readonly name: string | null }> => ({
  name: by,
  type: by === 'day' ? 'day' : 'text',
  value: ({ name }) => name,
});

export async function revenueReport(context: ReportContext): Promise<Report> {
  const { query, currency } = context;
  const trips = (await tripsOf(context)).filter(({ status }) => isCharged(status));
  const adjustments = await readAdjustments(context);
  const rows = grouped(trips, query.groupBy).map(({ name, members }) => ({
    name,
    sums: sumOf(members, currency, adjustments),
  }));
  const total = sumOf(trips, currency, adjustments);

  const columns: Column<(typeof rows)[number]>[] = [
    groupColumn(query.groupBy),
    countColumn('trips', total),
    countColumn('withoutPrice', total),
    ...amountColumns(total, adjustments),
    ...perMileColumns(total, adjustments),
  ];
  return toReport(context, columns, rows, {
    withoutPrice: total.withoutPrice,
    cards: ['trips', 'withoutPrice', 'revenue', 'loadedMiles', 'revenuePerMile'],
  });
}
