import type { LogSheet, LogTrip, TripLog, TripLogQuery } from '@armoosa/contracts';
import { together, type Prisma } from '@armoosa/database';
import { isCancelled, logGaps, type Signer } from '@armoosa/domain';
import { Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import type { Member } from '../auth/access.js';
import { conflict } from '../common/app-error.js';
import { decrypt } from '../common/encryption.js';
import {
  DONE_INCLUDE,
  isoOf,
  momentOf,
  personName,
  signaturePlace,
  toTrip,
  unsignedReasonOf,
} from './trip-data.js';

/** Every trip can have a drawing, so more would be too much for one answer. */
const MOST_TRIPS = 1000;

const LOG_INCLUDE = {
  ...DONE_INCLUDE,
  run: { include: { driver: true, vehicle: true } },
  noShowReason: true,
  signatures: { orderBy: { id: 'asc' } },
  // The same status twice is a change of the driver and not an arrival.
  events: {
    where: {
      OR: [
        { toStatus: 'ARRIVED', fromStatus: { not: 'ARRIVED' } },
        { toStatus: { in: ['CANCELLED', 'LATE_CANCEL'] } },
      ],
    },
    orderBy: { id: 'asc' },
  },
} as const satisfies Prisma.TripInclude;
type LogRow = Prisma.TripGetPayload<{ include: typeof LOG_INCLUDE }>;

/** A finished trip keeps its crew. Before that the crew of the run counts. */
const crewOfTrip = ({ status, driver, vehicle, run }: LogRow) =>
  status === 'COMPLETED' || status === 'NO_SHOW'
    ? { driver, vehicle }
    : { driver: run?.driver ?? null, vehicle: run?.vehicle ?? null };

/** The written proof of the trips, as payers ask for it: one sheet for each run and driver. */
@Injectable()
export class TripLogService {
  constructor(private readonly audit: AuditService) {}

  read(member: Member, { from, to }: TripLogQuery): Promise<TripLog> {
    const { companyId } = member;
    const days = { gte: new Date(from), lte: new Date(to) };
    return member.run(async (tx) => {
      const [company, setup, rows, shifts] = await together(
        () =>
          tx.company.findUniqueOrThrow({ where: { id: companyId }, include: { settings: true } }),
        () => tx.claimSetup.findUnique({ where: { companyId }, select: { npi: true } }),
        () =>
          tx.trip.findMany({
            where: {
              companyId,
              serviceDate: days,
              OR: [
                {
                  status: {
                    in: ['ASSIGNED', 'EN_ROUTE', 'ARRIVED', 'ON_BOARD', 'COMPLETED', 'NO_SHOW'],
                  },
                },
                // A trip that was cancelled on a run stays on the sheet of its driver.
                { status: { in: ['CANCELLED', 'LATE_CANCEL'] }, runId: { not: null } },
              ],
            },
            include: LOG_INCLUDE,
            orderBy: [{ serviceDate: 'asc' }, { pickupAt: 'asc' }, { number: 'asc' }],
            take: MOST_TRIPS + 1,
          }),
        () => tx.driverShift.findMany({ where: { companyId, run: { serviceDate: days } } }),
      );
      if (rows.length > MOST_TRIPS) {
        throw conflict('log_too_big', `A log has at most ${MOST_TRIPS} trips`);
      }
      const { settings } = company;
      const needsOdometer = settings?.tripOdometer ?? true;

      const sheets = new Map<string, LogSheet>();
      for (const row of rows) {
        const { driver, vehicle } = crewOfTrip(row);
        const serviceDate = row.serviceDate.toISOString().slice(0, 10);
        const id = [serviceDate, row.runId, driver?.id, vehicle?.id]
          .map((part) => part ?? '')
          .join();
        const sheet = sheets.get(id);
        const trip = this.toLogTrip(row, needsOdometer);
        if (sheet !== undefined) {
          sheet.trips.push(trip);
          continue;
        }
        const shift = shifts.find(
          ({ runId, driverId }) => runId === row.runId && driverId === driver?.id,
        );
        // After a change of the vehicle the readings are from different vehicles.
        const isSameVehicle =
          shift?.vehicleId === vehicle?.id && row.run?.vehicleId === vehicle?.id;
        sheets.set(id, {
          id,
          serviceDate,
          runName: row.run?.name ?? null,
          driverId: driver?.id ?? null,
          driverName: driver && personName(driver),
          vehicle: vehicle && {
            number: vehicle.fleetNumber,
            plate: vehicle.plate,
            vin: vehicle.vin,
          },
          attendants: row.run?.attendants ?? 0,
          shift:
            shift === undefined
              ? null
              : {
                  startedAt: shift.startedAt.toISOString(),
                  endedAt: isoOf(shift.endedAt),
                  startOdometer: isSameVehicle ? shift.startOdometer : null,
                  endOdometer: isSameVehicle ? shift.endOdometer : null,
                  signature: shift.signature && decrypt(shift.signature, signaturePlace(companyId)),
                },
          trips: [trip],
        });
      }

      await this.audit.record(tx, member, {
        action: 'READ',
        entityType: 'report',
        entityId: companyId,
        after: { report: 'tripLog', from, to, count: rows.length },
      });
      return {
        company: {
          name: company.name,
          address: settings?.billingAddress ?? null,
          phone: settings?.billingPhone ?? null,
          npi: setup?.npi ?? null,
        },
        asksOdometer: needsOdometer,
        sheets: [...sheets.values()].sort(
          (one, other) =>
            one.serviceDate.localeCompare(other.serviceDate) ||
            (one.driverName ?? '').localeCompare(other.driverName ?? ''),
        ),
      };
    });
  }

  private toLogTrip(row: LogRow, needsOdometer: boolean): LogTrip {
    const { driver, vehicle } = crewOfTrip(row);
    const trip = toTrip(row);
    const signature = row.signatures.at(-1);
    const unsignedReason = unsignedReasonOf(row);
    const wasCancelled = isCancelled(row.status);
    const arrival = row.events.findLast(({ toStatus }) => toStatus === 'ARRIVED');
    const cancel = wasCancelled
      ? row.events.findLast(({ toStatus }) => isCancelled(toStatus))
      : undefined;
    const isDone = row.status === 'COMPLETED';
    const hadPassenger = row.status !== 'NO_SHOW' && !wasCancelled;
    const facts = {
      status: row.status,
      arrivedAt: arrival === undefined ? null : momentOf(arrival).toISOString(),
      // A trip corrected to a no-show keeps its old times, but only in the history.
      pickedUpAt: hadPassenger ? isoOf(row.pickedUpAt) : null,
      droppedOffAt: isDone ? isoOf(row.droppedOffAt) : null,
      pickupOdometer: hadPassenger ? row.pickupOdometer : null,
      dropoffOdometer: isDone ? row.dropoffOdometer : null,
    };
    return {
      ...facts,
      id: row.id,
      number: row.number,
      payerId: row.payerId,
      payerName: trip.payerName,
      payerTripNumber: row.payerTripNumber,
      memberName: trip.memberName,
      memberNumber: row.member.memberNumber,
      levelOfService: trip.levelOfService,
      escorts: row.escorts,
      careAttendants: row.careAttendants,
      plannedAt: trip.pickupAt,
      pickup: { label: row.pickupLabel, address: row.pickupAddress },
      stops: trip.stops,
      dropoff: { label: row.dropoffLabel, address: row.dropoffAddress },
      noShowReason: row.status === 'NO_SHOW' ? (row.noShowReason?.label ?? null) : null,
      cancelledAt: cancel === undefined ? null : momentOf(cancel).toISOString(),
      cancelNote: cancel?.note ?? null,
      signature:
        isDone && signature !== undefined
          ? {
              signer: signature.signer as Signer,
              name: signature.name,
              drawing: decrypt(signature.drawing, signaturePlace(row.companyId)),
            }
          : null,
      unsignedReason: isDone ? unsignedReason : null,
      isOutside: row.isOutside,
      isCorrected: trip.isCorrected,
      gaps: logGaps(
        {
          ...facts,
          hasDriver: driver !== null,
          hasVehicle: vehicle !== null,
          isSigned: signature !== undefined || unsignedReason !== null,
        },
        needsOdometer,
      ),
    };
  }
}
