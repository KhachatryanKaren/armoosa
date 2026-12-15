import type { OpenedTrip, ReturnTrip, Trip, TripInput } from '@armoosa/contracts';
import type { Prisma } from '@armoosa/database';
import {
  addMinutes,
  toLocal,
  toMoment,
  type PlannedTrip,
  type PositionType,
  type RunFacts,
} from '@armoosa/domain';
import type { AuditValues } from '../audit/audit.service.js';
import { decrypt, encrypt } from '../common/encryption.js';

export const TRIP_INCLUDE = {
  member: true,
  levelOfService: true,
  payer: true,
  run: true,
  stops: { orderBy: { position: 'asc' } },
  dispatchers: true,
} as const satisfies Prisma.TripInclude;
export type TripRow = Prisma.TripGetPayload<{ include: typeof TRIP_INCLUDE }>;

export const RUN_INCLUDE = {
  unit: true,
  driver: true,
  vehicle: true,
} as const satisfies Prisma.RunInclude;
export type RunRow = Prisma.RunGetPayload<{ include: typeof RUN_INCLUDE }>;

export interface CompanyRules {
  readonly timezone: string;
  readonly pickupWindowMinutes: number;
  readonly lateCancelHours: number;
  readonly onTimeToleranceMinutes: number;
  readonly dwellMinutes: number;
}

const notesPlace = (companyId: string) => `${companyId}:trips:notes`;
const dayOf = (date: Date) => date.toISOString().slice(0, 10);
const optionalDayOf = (date: Date | null) => (date === null ? null : dayOf(date));
export const isoOf = (date: Date | null) => date?.toISOString() ?? null;
export const personName = (person: { firstName: string; lastName: string }) =>
  `${person.firstName} ${person.lastName}`;

export const vehicleName = (vehicle: { fleetNumber: string; plate: string }) =>
  `${vehicle.fleetNumber} ${vehicle.plate}`;

/** Planned times as moments. The end of the window follows the trip, or the company setting. */
export function plannedTimes(
  serviceDate: string,
  pickupTime: string | null,
  windowMinutes: number | null,
  rules: CompanyRules,
): { pickupAt: Date | null; pickupUntil: Date | null } {
  if (pickupTime === null) {
    return { pickupAt: null, pickupUntil: null };
  }
  const pickupAt = toMoment(serviceDate, pickupTime, rules.timezone);
  return {
    pickupAt,
    pickupUntil: addMinutes(pickupAt, windowMinutes ?? rules.pickupWindowMinutes),
  };
}

/** The way back: the two places exchanged, without stops, with its own time or as a will-call. */
export function toReturnInput(
  there: TripInput,
  returnTrip: Exclude<ReturnTrip, 'NONE'>,
  returnTime: string | null,
): TripInput {
  return {
    ...there,
    willCall: returnTrip === 'WILL_CALL',
    pickupTime: returnTime,
    appointmentTime: null,
    pickupFacilityId: there.dropoffFacilityId,
    pickupLabel: there.dropoffLabel,
    pickupAddress: there.dropoffAddress,
    dropoffFacilityId: there.pickupFacilityId,
    dropoffLabel: there.pickupLabel,
    dropoffAddress: there.pickupAddress,
    stops: [],
  };
}

/** Form values as database columns, and the stops as rows of their own table. */
export function toTripData(companyId: string, input: TripInput, rules: CompanyRules) {
  const { willCall, pickupTime, appointmentTime, serviceDate, notes, stops, ...rest } = input;
  return {
    columns: {
      ...rest,
      serviceDate: new Date(serviceDate),
      ...plannedTimes(serviceDate, willCall ? null : pickupTime, input.windowMinutes, rules),
      appointmentAt:
        appointmentTime === null ? null : toMoment(serviceDate, appointmentTime, rules.timezone),
      notes: notes === null ? null : encrypt(notes, notesPlace(companyId)),
    },
    stops: stops.map((stop, index) => ({ ...stop, position: index + 1 })),
  };
}

/** Database columns as form values. The opposite of `toTripData`. */
export function toTripInput(row: TripRow, timezone: string): OpenedTrip['input'] {
  const timeOf = (moment: Date | null) => (moment === null ? null : toLocal(moment, timezone).time);
  return {
    memberId: row.memberId,
    serviceDate: dayOf(row.serviceDate),
    willCall: row.status === 'WILL_CALL',
    pickupTime: timeOf(row.pickupAt),
    windowMinutes: row.windowMinutes,
    appointmentTime: timeOf(row.appointmentAt),
    pickupFacilityId: row.pickupFacilityId,
    pickupLabel: row.pickupLabel,
    pickupAddress: row.pickupAddress,
    dropoffFacilityId: row.dropoffFacilityId,
    dropoffLabel: row.dropoffLabel,
    dropoffAddress: row.dropoffAddress,
    stops: row.stops.map(({ facilityId, label, address }) => ({ facilityId, label, address })),
    levelOfServiceId: row.levelOfServiceId,
    payerId: row.payerId,
    authorizationId: row.authorizationId,
    escorts: row.escorts,
    careAttendants: row.careAttendants,
    notes: row.notes === null ? null : decrypt(row.notes, notesPlace(row.companyId)),
  };
}

/** Form values for the change history. The stops are one readable line. */
export function toTripValues({ stops, ...input }: OpenedTrip['input']): AuditValues {
  return {
    ...input,
    stops:
      stops
        .map(({ label, address }) => (label === null ? address : `${label}, ${address}`))
        .join(' → ') || null,
  };
}

export const hideNotes = (values: AuditValues): AuditValues =>
  values.notes == null ? values : { ...values, notes: '[protected]' };

export function toTrip(row: TripRow): Trip {
  const { member } = row;
  return {
    id: row.id,
    number: row.number,
    status: row.status,
    serviceDate: dayOf(row.serviceDate),
    memberId: member.id,
    memberName: personName(member),
    memberPhone: member.mobile ?? member.phone,
    memberAlert: member.alert,
    pickupAt: isoOf(row.pickupAt),
    pickupUntil: isoOf(row.pickupUntil),
    appointmentAt: isoOf(row.appointmentAt),
    pickupLabel: row.pickupLabel,
    pickupAddress: row.pickupAddress,
    dropoffLabel: row.dropoffLabel,
    dropoffAddress: row.dropoffAddress,
    stops: row.stops.map(({ label, address }) => ({ label, address })),
    levelOfService: row.levelOfService.name,
    escorts: row.escorts,
    careAttendants: row.careAttendants,
    payerName: row.payer?.name ?? null,
    runId: row.runId,
    runName: row.run?.name ?? null,
    standingOrderId: row.standingOrderId,
    isOutside: row.isOutside,
    dispatcherIds: row.dispatchers.map(({ userId }) => userId),
  };
}

/** Driver and vehicle of a run in one short text. */
export const crewOf = ({ driver, vehicle }: Pick<RunRow, 'driver' | 'vehicle'>) =>
  [driver === null ? '–' : personName(driver), vehicle === null ? '–' : vehicleName(vehicle)].join(
    ', ',
  );

/** What the capacity check needs. A trip without a pickup time takes no place yet. */
export function toPlannedTrip(
  row: TripRow,
  { dwellMinutes }: CompanyRules,
): (PlannedTrip & { serviceDate: string }) | null {
  if (row.pickupAt === null) {
    return null;
  }
  const { positionType, capacityUnits, requiresLift } = row.levelOfService;
  return {
    serviceDate: dayOf(row.serviceDate),
    pickupAt: row.pickupAt,
    appointmentAt: row.appointmentAt,
    stopMinutes: row.stops.length * dwellMinutes,
    positionType: positionType as PositionType,
    capacityUnits,
    requiresLift,
    escorts: row.escorts,
    careAttendants: row.careAttendants,
  };
}

export function toRunFacts(run: RunRow, timezone: string): RunFacts {
  const { driver, vehicle } = run;
  const serviceDate = dayOf(run.serviceDate);
  const startsAt = toMoment(serviceDate, run.startTime, timezone);
  const endsAt = toMoment(serviceDate, run.endTime, timezone);
  return {
    serviceDate,
    status: run.status,
    attendants: run.attendants,
    startsAt,
    // A night run ends on the next day.
    endsAt: endsAt > startsAt ? endsAt : addMinutes(endsAt, 24 * 60),
    driver: driver && {
      status: driver.status,
      licenseExpiresOn: optionalDayOf(driver.licenseExpiresOn),
    },
    vehicle: vehicle && {
      status: vehicle.status,
      ambulatorySeats: vehicle.ambulatorySeats,
      wheelchairPositions: vehicle.wheelchairPositions,
      stretcherPositions: vehicle.stretcherPositions,
      hasLift: vehicle.hasLift,
      documentDates: [
        vehicle.insuranceExpiresOn,
        vehicle.registrationExpiresOn,
        vehicle.inspectionDueOn,
      ].map(optionalDayOf),
    },
  };
}
