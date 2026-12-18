import type { Report } from '@armoosa/contracts';
import type { Prisma } from '@armoosa/database';
import { minutesLate } from '@armoosa/domain';
import { isoOf, momentOf, personName } from '../trips/trip-data.js';
import { GROUP_SELECT, groupColumn, grouped } from './grouped-reports.js';
import { dayOf, chosenTrips, toReport, type Column, type ReportContext } from './table.js';

const TRIP_SELECT = {
  ...GROUP_SELECT,
  number: true,
  status: true,
  member: { select: { firstName: true, lastName: true } },
  pickupAt: true,
  pickupUntil: true,
  appointmentAt: true,
  pickedUpAt: true,
  droppedOffAt: true,
  events: {
    where: { toStatus: 'ARRIVED' },
    select: { fromStatus: true, happenedAt: true, createdAt: true },
    orderBy: { id: 'desc' },
  },
} as const satisfies Prisma.TripSelect;
type TripRow = Prisma.TripGetPayload<{ select: typeof TRIP_SELECT }>;

/** A passenger who was already in the vehicle was not waiting for the driver any more. */
function reachedAt({ events, pickedUpAt }: TripRow): Date | null {
  // The same status twice is a change of the driver and not an arrival.
  const arrival = events.find(({ fromStatus }) => fromStatus !== 'ARRIVED');
  const arrivedAt = arrival === undefined ? null : momentOf(arrival);
  if (arrivedAt === null || pickedUpAt === null) {
    return arrivedAt ?? pickedUpAt;
  }
  return arrivedAt < pickedUpAt ? arrivedAt : pickedUpAt;
}

/**
 * Finished trips that had a planned pickup time. A trip done outside the system has only the
 * real time, so nobody can say if it was late.
 */
async function readTrips(context: ReportContext) {
  const { tx, companyId } = context;
  const { onTimeToleranceMinutes: tolerance } = await tx.companySettings.findUniqueOrThrow({
    where: { companyId },
  });
  const trips = await tx.trip.findMany({
    where: {
      AND: [
        chosenTrips(context),
        {
          status: { in: ['COMPLETED', 'NO_SHOW'] },
          isOutside: false,
          pickupUntil: { not: null },
        },
      ],
    },
    select: TRIP_SELECT,
    orderBy: [{ serviceDate: 'asc' }, { pickupAt: 'asc' }, { number: 'asc' }],
  });
  return trips.map((trip) => {
    const { pickupUntil, appointmentAt, droppedOffAt } = trip;
    const arrivedAt = reachedAt(trip);
    return {
      ...trip,
      arrivedAt,
      /** Minutes, 0 when in time, and `null` when a time is missing. */
      pickupDelay:
        pickupUntil === null || arrivedAt === null
          ? null
          : minutesLate(pickupUntil, arrivedAt, tolerance),
      appointmentDelay:
        appointmentAt === null || droppedOffAt === null
          ? null
          : minutesLate(appointmentAt, droppedOffAt, 0),
    };
  });
}
type MeasuredTrip = Awaited<ReturnType<typeof readTrips>>[number];

function countsOf(trips: readonly MeasuredTrip[]) {
  const delays = trips.flatMap(({ pickupDelay }) => (pickupDelay === null ? [] : [pickupDelay]));
  const late = delays.filter((delay) => delay > 0);
  const atAppointment = trips.filter(({ appointmentDelay }) => appointmentDelay !== null);
  const onTime = delays.length - late.length;
  return {
    pickups: delays.length,
    onTime,
    late: late.length,
    onTimeShare: delays.length === 0 ? null : ((onTime / delays.length) * 100).toFixed(2),
    averageDelay:
      late.length === 0
        ? null
        : Math.round(late.reduce((sum, delay) => sum + delay, 0) / late.length),
    appointments: atAppointment.length,
    lateArrivals: atAppointment.filter(({ appointmentDelay }) => appointmentDelay !== 0).length,
    withoutTime: trips.length - delays.length,
  };
}
type Counts = ReturnType<typeof countsOf>;

export async function onTimeReport(context: ReportContext): Promise<Report> {
  const trips = await readTrips(context);
  const rows = grouped(trips, context.query.groupBy).map(({ name, members }) => ({
    name,
    counts: countsOf(members),
  }));
  const total = countsOf(trips);
  const column = (
    name: keyof Counts,
    type: 'number' | 'decimal' = 'number',
  ): Column<(typeof rows)[number]> => ({
    name,
    type,
    value: ({ counts }) => counts[name],
    total: total[name],
  });
  return toReport(
    context,
    [
      groupColumn(context.query.groupBy),
      column('pickups'),
      column('onTime'),
      column('late'),
      column('onTimeShare', 'decimal'),
      column('averageDelay'),
      column('appointments'),
      column('lateArrivals'),
      column('withoutTime'),
    ],
    rows,
    { cards: ['pickups', 'onTime', 'late', 'onTimeShare', 'lateArrivals'] },
  );
}

export async function lateTripsReport(context: ReportContext): Promise<Report> {
  const isLate = (delay: number | null) => delay !== null && delay > 0;
  const rows = (await readTrips(context)).filter(
    ({ pickupDelay, appointmentDelay }) => isLate(pickupDelay) || isLate(appointmentDelay),
  );
  const columns: Column<MeasuredTrip>[] = [
    { name: 'tripNumber', type: 'plainNumber', value: (row) => row.number },
    { name: 'day', type: 'day', value: (row) => dayOf(row.serviceDate) },
    { name: 'passenger', type: 'text', value: (row) => personName(row.member) },
    { name: 'status', type: 'tripStatus', value: (row) => row.status },
    { name: 'payer', type: 'text', value: (row) => row.payer?.name ?? null },
    { name: 'driver', type: 'text', value: (row) => row.driver && personName(row.driver) },
    { name: 'plannedPickup', type: 'moment', value: (row) => isoOf(row.pickupAt) },
    { name: 'arrivedAt', type: 'moment', value: (row) => isoOf(row.arrivedAt) },
    { name: 'pickupDelay', type: 'number', value: (row) => row.pickupDelay },
    { name: 'appointmentAt', type: 'moment', value: (row) => isoOf(row.appointmentAt) },
    { name: 'droppedOffAt', type: 'moment', value: (row) => isoOf(row.droppedOffAt) },
    { name: 'appointmentDelay', type: 'number', value: (row) => row.appointmentDelay },
  ];
  return toReport(context, columns, rows);
}
