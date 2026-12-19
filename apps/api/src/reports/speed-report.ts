import type { Report } from '@armoosa/contracts';
import { fasterThan, speedIn } from '@armoosa/domain';
import { personName, vehicleName } from '../trips/trip-data.js';
import { dayOf, inPeriod, rowLimit, toReport, type Column, type ReportContext } from './table.js';

/**
 * Shifts on which the phone of the driver measured more than the limit of the company.
 * The limit of today counts, because older limits are not saved.
 */
export async function speedReport(context: ReportContext): Promise<Report> {
  const { tx, companyId, query } = context;
  const { run, driverId, vehicleId } = query;
  const { speedLimit: limit, distanceUnit: unit } = await tx.companySettings.findUniqueOrThrow({
    where: { companyId },
  });
  // Without a limit nothing is too fast.
  if (limit === 0) {
    return toReport(context, [], []);
  }
  const fast = await tx.driverPosition.groupBy({
    by: ['shiftId'],
    where: {
      companyId,
      speed: { gte: fasterThan(limit, unit) },
      shift: {
        is: {
          run: { is: { ...inPeriod(context), ...(run !== undefined && { name: run }) } },
          ...(driverId !== undefined && { driverId }),
          ...(vehicleId !== undefined && { vehicleId }),
        },
      },
    },
    _count: true,
    _max: { speed: true },
  });
  const shifts = await tx.driverShift.findMany({
    where: { companyId, id: { in: fast.map(({ shiftId }) => shiftId) } },
    include: { driver: true, vehicle: true, run: true },
  });
  const shiftOf = new Map(shifts.map((shift) => [shift.id, shift]));
  const rows = fast
    .flatMap(({ shiftId, _count, _max }) => {
      const shift = shiftOf.get(shiftId);
      return shift === undefined
        ? []
        : [{ shift, count: _count, top: speedIn(_max.speed ?? 0, unit) }];
    })
    .sort(
      (one, other) =>
        other.shift.run.serviceDate.getTime() - one.shift.run.serviceDate.getTime() ||
        other.top - one.top,
    );
  type Row = (typeof rows)[number];
  const columns: Column<Row>[] = [
    { name: 'day', type: 'day', value: ({ shift }) => dayOf(shift.run.serviceDate) },
    { name: 'driver', type: 'text', value: ({ shift }) => personName(shift.driver) },
    { name: 'vehicle', type: 'text', value: ({ shift }) => vehicleName(shift.vehicle) },
    { name: 'run', type: 'text', value: ({ shift }) => shift.run.name },
    { name: 'topSpeed', type: 'number', value: ({ top }) => top },
    { name: 'speedLimit', type: 'number', value: () => limit },
    { name: 'fastPositions', type: 'number', value: ({ count }) => count },
  ];
  return toReport(context, columns, rows.slice(0, rowLimit(context)), { count: rows.length });
}
