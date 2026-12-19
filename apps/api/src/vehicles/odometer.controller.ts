import { idSchema, type OdometerHistory } from '@armoosa/contracts';
import type { Transaction } from '@armoosa/database';
import { toLocal } from '@armoosa/domain';
import { Controller, Get, Param } from '@nestjs/common';
import { CurrentMember, Requires, type Member } from '../auth/access.js';
import { notFound } from '../common/app-error.js';
import { personName } from '../trips/trip-data.js';

const MOST_READINGS = 200;
/** One more shows that there are older ones, and gives the distance of the last shown one. */
const take = MOST_READINGS + 1;

type Reading = Omit<OdometerHistory['readings'][number], 'distance'>;

/** Collected from everywhere a reading is written down, so nobody enters one twice. */
@Controller('companies/:companyId/vehicles')
export class OdometerController {
  @Get(':id/odometer')
  @Requires('vehicles:view')
  history(
    @CurrentMember() { companyId, run }: Member,
    @Param('id', { schema: idSchema }) id: string,
  ): Promise<OdometerHistory> {
    return run(async (tx) => {
      if ((await tx.vehicle.count({ where: { id, companyId } })) === 0) {
        throw notFound();
      }
      const { timezone } = await tx.companySettings.findUniqueOrThrow({ where: { companyId } });
      const dayOf = (moment: Date) => toLocal(moment, timezone).day;
      const readings = [
        ...(await shiftReadings(tx, companyId, id, dayOf)),
        ...(await tripReadings(tx, companyId, id, dayOf)),
        ...(await costReadings(tx, companyId, id)),
        ...(await typedReadings(tx, companyId, id, dayOf)),
      ];
      // Costs have a day but no time. On one day the higher reading is the later one.
      readings.sort((a, b) => b.day.localeCompare(a.day) || b.value - a.value);
      return {
        readings: readings.slice(0, MOST_READINGS).map((reading, index) => {
          const before = readings[index + 1];
          return { ...reading, distance: before ? reading.value - before.value : null };
        }),
        hasMore: readings.length > MOST_READINGS,
      };
    });
  }
}

async function shiftReadings(
  tx: Transaction,
  companyId: string,
  vehicleId: string,
  dayOf: (moment: Date) => string,
): Promise<Reading[]> {
  const starts = await tx.driverShift.findMany({
    where: { companyId, vehicleId, startOdometer: { not: null } },
    include: { driver: true },
    orderBy: { startedAt: 'desc' },
    take,
  });
  // The vehicle can change during a shift. The run has the one that was driven at the end.
  const ends = await tx.driverShift.findMany({
    where: { companyId, run: { vehicleId }, endOdometer: { not: null }, endedAt: { not: null } },
    include: { driver: true },
    orderBy: { endedAt: 'desc' },
    take,
  });
  return [
    ...starts.map((shift) => ({
      value: shift.startOdometer ?? 0,
      day: dayOf(shift.startedAt),
      source: 'SHIFT_START' as const,
      by: personName(shift.driver),
    })),
    ...ends.map((shift) => ({
      value: shift.endOdometer ?? 0,
      day: dayOf(shift.endedAt ?? shift.startedAt),
      source: 'SHIFT_END' as const,
      by: personName(shift.driver),
    })),
  ];
}

/** A finished trip keeps the vehicle that really drove it. */
async function tripReadings(
  tx: Transaction,
  companyId: string,
  vehicleId: string,
  dayOf: (moment: Date) => string,
): Promise<Reading[]> {
  const trips = await tx.trip.findMany({
    where: {
      companyId,
      vehicleId,
      status: 'COMPLETED',
      OR: [{ pickupOdometer: { not: null } }, { dropoffOdometer: { not: null } }],
    },
    include: { driver: true },
    orderBy: { serviceDate: 'desc' },
    // Every trip can have two readings.
    take,
  });
  return trips.flatMap((trip) => {
    const by = trip.driver && personName(trip.driver);
    // An office that corrects a trip can leave the time empty. The day of the trip has no time.
    const day = (moment: Date | null) =>
      moment ? dayOf(moment) : trip.serviceDate.toISOString().slice(0, 10);
    return [
      ...(trip.pickupOdometer === null
        ? []
        : [
            {
              value: trip.pickupOdometer,
              day: day(trip.pickedUpAt),
              source: 'PICKUP' as const,
              by,
            },
          ]),
      ...(trip.dropoffOdometer === null
        ? []
        : [
            {
              value: trip.dropoffOdometer,
              day: day(trip.droppedOffAt),
              source: 'DROPOFF' as const,
              by,
            },
          ]),
    ];
  });
}

async function costReadings(
  tx: Transaction,
  companyId: string,
  vehicleId: string,
): Promise<Reading[]> {
  const where = { companyId, vehicleId, odometer: { not: null } };
  const fuel = await tx.fuel.findMany({
    where,
    include: { driver: true },
    orderBy: { filledOn: 'desc' },
    take,
  });
  const maintenance = await tx.maintenance.findMany({ where, orderBy: { doneOn: 'desc' }, take });
  return [
    ...fuel.map(({ odometer, filledOn, driver }) => ({
      value: odometer ?? 0,
      day: filledOn.toISOString().slice(0, 10),
      source: 'FUEL' as const,
      by: driver && personName(driver),
    })),
    ...maintenance.map(({ odometer, doneOn }) => ({
      value: odometer ?? 0,
      day: doneOn.toISOString().slice(0, 10),
      source: 'MAINTENANCE' as const,
      by: null,
    })),
  ];
}

/** The record of the vehicle keeps only the last typed number. The change history has all. */
async function typedReadings(
  tx: Transaction,
  companyId: string,
  vehicleId: string,
  dayOf: (moment: Date) => string,
): Promise<Reading[]> {
  const events = await tx.auditEvent.findMany({
    where: {
      companyId,
      entityType: 'vehicle',
      entityId: vehicleId,
      action: { in: ['CREATE', 'UPDATE'] },
      after: { path: ['odometer'], gte: 0 },
    },
    orderBy: { createdAt: 'desc' },
    take,
  });
  return events.flatMap(({ after, createdAt, actorName }) => {
    const value =
      after !== null && typeof after === 'object' && 'odometer' in after && after.odometer;
    return typeof value === 'number'
      ? [{ value, day: dayOf(createdAt), source: 'VEHICLE' as const, by: actorName }]
      : [];
  });
}
