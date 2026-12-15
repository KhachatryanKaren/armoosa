import type { Report } from '@armoosa/contracts';
import type { Prisma } from '@armoosa/database';
import { FINISHED_STATUSES, waitedMinutes } from '@armoosa/domain';
import { isoOf, momentOf, personName, vehicleName } from '../trips/trip-data.js';
import { figuresOf, readAdjustments } from './adjustments.js';
import {
  countedCharge,
  dayOf,
  hundredths,
  inPeriod,
  rowLimit,
  toReport,
  toText,
  withoutPrice,
  type Column,
  type ReportContext,
} from './table.js';

const placeOf = (label: string | null, address: string) =>
  label === null ? address : `${label}, ${address}`;

const ORDER = [
  { serviceDate: 'asc' },
  { pickupAt: 'asc' },
  { number: 'asc' },
] as const satisfies Prisma.TripOrderByWithRelationInput[];

const NAMES = {
  member: { select: { firstName: true, lastName: true } },
  driver: { select: { firstName: true, lastName: true } },
  payer: { select: { name: true } },
} as const;

const DECIMAL = { type: 'decimal' } as const;

export async function tripsReport(context: ReportContext): Promise<Report> {
  const { tx } = context;
  const where = inPeriod(context);
  const count = await tx.trip.count({ where });
  const rows = await tx.trip.findMany({
    where,
    include: {
      ...NAMES,
      vehicle: { select: { fleetNumber: true, plate: true } },
      run: { select: { name: true } },
      levelOfService: { select: { name: true } },
      charge: true,
      // Only a correction goes on from a finished status.
      _count: {
        select: { events: { where: { fromStatus: { in: [...FINISHED_STATUSES] } } } },
      },
    },
    orderBy: ORDER,
    take: rowLimit(context),
  });
  const { _sum } = await tx.tripCharge.aggregate({
    where: { ...countedCharge(context), trip: where },
    _sum: { total: true, loadedMiles: true, deadheadMiles: true },
  });
  type Row = (typeof rows)[number];
  const adjustments = await readAdjustments(context);
  /** The calculated figure, and the corrected one when there is any. */
  const amountColumns = (
    name: 'loadedMiles' | 'deadheadMiles' | 'price',
    figure: 'loadedMiles' | 'deadheadMiles' | 'revenue',
    sum: Prisma.Decimal | null,
  ): Column<Row>[] => {
    const calculated = hundredths(sum ?? 0);
    const type = figure === 'revenue' ? ({ type: 'money', isMoney: true } as const) : DECIMAL;
    const calculatedOf = ({ charge }: Row) => figuresOf(charge, context.currency)?.[figure];
    const textOf = (value: number | undefined) => (value === undefined ? null : toText(value));
    return [
      { name, ...type, value: (row) => textOf(calculatedOf(row)), total: toText(calculated) },
      ...(adjustments.has(figure)
        ? [
            {
              name: `${name}Adjusted`,
              ...type,
              value: (row: Row) => textOf(adjustments.valueOf(figure, row.id) ?? calculatedOf(row)),
              total: toText(calculated + adjustments.difference(figure)),
            } as const,
          ]
        : []),
    ];
  };

  const columns: Column<Row>[] = [
    { name: 'tripNumber', type: 'plainNumber', value: (row) => row.number },
    { name: 'day', type: 'day', value: (row) => dayOf(row.serviceDate) },
    { name: 'passenger', type: 'text', value: (row) => personName(row.member) },
    { name: 'status', type: 'tripStatus', value: (row) => row.status },
    { name: 'payer', type: 'text', value: (row) => row.payer?.name ?? null },
    { name: 'levelOfService', type: 'text', value: (row) => row.levelOfService.name },
    { name: 'from', type: 'text', value: (row) => placeOf(row.pickupLabel, row.pickupAddress) },
    { name: 'to', type: 'text', value: (row) => placeOf(row.dropoffLabel, row.dropoffAddress) },
    { name: 'plannedPickup', type: 'moment', value: (row) => isoOf(row.pickupAt) },
    { name: 'pickedUpAt', type: 'moment', value: (row) => isoOf(row.pickedUpAt) },
    { name: 'droppedOffAt', type: 'moment', value: (row) => isoOf(row.droppedOffAt) },
    { name: 'driver', type: 'text', value: (row) => row.driver && personName(row.driver) },
    { name: 'vehicle', type: 'text', value: (row) => row.vehicle && vehicleName(row.vehicle) },
    { name: 'run', type: 'text', value: (row) => row.run?.name ?? null },
    ...amountColumns('loadedMiles', 'loadedMiles', _sum.loadedMiles),
    ...amountColumns('deadheadMiles', 'deadheadMiles', _sum.deadheadMiles),
    ...amountColumns('price', 'revenue', _sum.total),
    { name: 'isOutside', type: 'yesNo', value: (row) => row.isOutside },
    { name: 'isCorrected', type: 'yesNo', value: (row) => row._count.events > 0 },
  ];
  return toReport(context, columns, rows, {
    count,
    keyOf: ({ id }) => id,
    withoutPrice: await withoutPrice(context, where),
  });
}

const NOT_PERFORMED = ['NO_SHOW', 'CANCELLED', 'LATE_CANCEL'] as const;

export async function notPerformedReport(context: ReportContext): Promise<Report> {
  const { tx } = context;
  const where = {
    ...inPeriod(context),
    status: { in: [...NOT_PERFORMED] },
  } satisfies Prisma.TripWhereInput;
  const count = await tx.trip.count({ where });
  const rows = await tx.trip.findMany({
    where,
    include: {
      ...NAMES,
      noShowReason: { select: { label: true } },
      charge: true,
      events: {
        where: { toStatus: { in: ['ARRIVED', ...NOT_PERFORMED] } },
        orderBy: { id: 'desc' },
      },
    },
    orderBy: ORDER,
    take: rowLimit(context),
  });
  const { _sum } = await tx.tripCharge.aggregate({
    where: { ...countedCharge(context), trip: where },
    _sum: { total: true },
  });
  type Row = (typeof rows)[number];
  const chargeOf = ({ charge }: Row) =>
    figuresOf(charge, context.currency) === null ? null : charge;
  // The same status twice is a change of the driver and not an arrival.
  const arrivalOf = ({ events }: Row) =>
    events.find(({ fromStatus, toStatus }) => toStatus === 'ARRIVED' && fromStatus !== 'ARRIVED');
  const timeOf = (event: Row['events'][number] | undefined) =>
    event === undefined ? null : momentOf(event);
  const endOf = ({ events, status }: Row) => events.find(({ toStatus }) => toStatus === status);

  const columns: Column<Row>[] = [
    { name: 'tripNumber', type: 'plainNumber', value: (row) => row.number },
    { name: 'day', type: 'day', value: (row) => dayOf(row.serviceDate) },
    { name: 'passenger', type: 'text', value: (row) => personName(row.member) },
    { name: 'status', type: 'tripStatus', value: (row) => row.status },
    {
      name: 'reason',
      type: 'text',
      value: (row) => row.noShowReason?.label ?? endOf(row)?.note ?? null,
    },
    { name: 'payer', type: 'text', value: (row) => row.payer?.name ?? null },
    { name: 'driver', type: 'text', value: (row) => row.driver && personName(row.driver) },
    { name: 'plannedPickup', type: 'moment', value: (row) => isoOf(row.pickupAt) },
    {
      name: 'arrivedAt',
      type: 'moment',
      value: (row) => isoOf(timeOf(arrivalOf(row))),
    },
    { name: 'arrivalBy', type: 'text', value: (row) => arrivalOf(row)?.actorName ?? null },
    {
      name: 'waitMinutes',
      type: 'number',
      value: (row) => {
        const left = row.events.find(
          ({ fromStatus, toStatus }) => fromStatus === 'ARRIVED' && toStatus === 'NO_SHOW',
        );
        return waitedMinutes(timeOf(arrivalOf(row)), null, timeOf(left));
      },
    },
    { name: 'markedBy', type: 'text', value: (row) => endOf(row)?.actorName ?? null },
    {
      name: 'price',
      type: 'money',
      isMoney: true,
      value: (row) => chargeOf(row)?.total.toFixed(2) ?? null,
      total: _sum.total?.toFixed(2) ?? '0.00',
    },
    {
      name: 'notBilled',
      type: 'notBilled',
      isMoney: true,
      value: (row) => chargeOf(row)?.notBilledReason ?? null,
    },
  ];
  return toReport(context, columns, rows, {
    count,
    withoutPrice: await withoutPrice(context, where),
  });
}
