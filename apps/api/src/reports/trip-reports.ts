import type { Report } from '@armoosa/contracts';
import type { Prisma } from '@armoosa/database';
import { FINISHED_STATUSES, waitedMinutes } from '@armoosa/domain';
import { isoOf, personName, vehicleName } from '../trips/trip-data.js';
import {
  countedCharge,
  dayOf,
  inPeriod,
  rowLimit,
  toReport,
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
  const chargeOf = ({ charge }: Row) =>
    charge !== null && !charge.isOutdated && charge.currency === context.currency ? charge : null;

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
    {
      name: 'loadedMiles',
      type: 'decimal',
      value: (row) => chargeOf(row)?.loadedMiles.toFixed(2) ?? null,
      total: _sum.loadedMiles?.toFixed(2) ?? '0.00',
    },
    {
      name: 'deadheadMiles',
      type: 'decimal',
      value: (row) => chargeOf(row)?.deadheadMiles.toFixed(2) ?? null,
      total: _sum.deadheadMiles?.toFixed(2) ?? '0.00',
    },
    {
      name: 'price',
      type: 'money',
      isMoney: true,
      value: (row) => chargeOf(row)?.total.toFixed(2) ?? null,
      total: _sum.total?.toFixed(2) ?? '0.00',
    },
    { name: 'isOutside', type: 'yesNo', value: (row) => row.isOutside },
    { name: 'isCorrected', type: 'yesNo', value: (row) => row._count.events > 0 },
  ];
  return toReport(context, columns, rows, {
    count,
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
    charge !== null && !charge.isOutdated && charge.currency === context.currency ? charge : null;
  // The same status twice is a change of the driver and not an arrival.
  const arrivalOf = ({ events }: Row) =>
    events.find(({ fromStatus, toStatus }) => toStatus === 'ARRIVED' && fromStatus !== 'ARRIVED');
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
      value: (row) => isoOf(arrivalOf(row)?.createdAt ?? null),
    },
    { name: 'arrivalBy', type: 'text', value: (row) => arrivalOf(row)?.actorName ?? null },
    {
      name: 'waitMinutes',
      type: 'number',
      value: (row) => {
        const left = row.events.find(
          ({ fromStatus, toStatus }) => fromStatus === 'ARRIVED' && toStatus === 'NO_SHOW',
        );
        return waitedMinutes(arrivalOf(row)?.createdAt ?? null, null, left?.createdAt ?? null);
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
