import type {
  CorrectDetailsInput,
  OpenedTrip,
  ReturnTrip,
  Trip,
  TripInput,
} from '@armoosa/contracts';
import type { Prisma } from '@armoosa/database';
import {
  addMinutes,
  breaksInOrder,
  FINISHED_STATUSES,
  toLocal,
  toLocalText,
  toMoment,
  type PlannedTrip,
  type PositionType,
  type RunFacts,
  type TripStatus,
} from '@armoosa/domain';
import type { AuditValues } from '../audit/audit.service.js';
import { decrypt, encrypt } from '../common/encryption.js';

const FINISHED: TripStatus[] = [...FINISHED_STATUSES];

export const TRIP_INCLUDE = {
  member: true,
  levelOfService: true,
  payer: true,
  run: true,
  stops: { orderBy: { position: 'asc' } },
  dispatchers: true,
  // Only a correction goes on from a finished status.
  _count: { select: { events: { where: { fromStatus: { in: FINISHED } } } } },
} as const satisfies Prisma.TripInclude;
export type TripRow = Prisma.TripGetPayload<{ include: typeof TRIP_INCLUDE }>;

/** A finished trip with the people and the vehicle that did it. */
export const DONE_INCLUDE = {
  ...TRIP_INCLUDE,
  driver: true,
  vehicle: true,
} as const satisfies Prisma.TripInclude;
export type DoneRow = Prisma.TripGetPayload<{ include: typeof DONE_INCLUDE }>;

export const RUN_INCLUDE = {
  unit: true,
  driver: true,
  vehicle: true,
  vehicleGroup: true,
  garage: true,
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
export const notesOf = (row: { companyId: string; notes: string | null }) =>
  row.notes === null ? null : decrypt(row.notes, notesPlace(row.companyId));
const dayOf = (date: Date) => date.toISOString().slice(0, 10);
const optionalDayOf = (date: Date | null) => (date === null ? null : dayOf(date));
export const isoOf = (date: Date | null) => date?.toISOString() ?? null;
/** When a step happened. The driver app can send it later. */
export const momentOf = (event: { happenedAt: Date | null; createdAt: Date }) =>
  event.happenedAt ?? event.createdAt;
export const signaturePlace = (companyId: string) => `${companyId}:trip_signature:drawing`;
const unsignedPlace = (companyId: string) => `${companyId}:trips:unsigned_reason`;
export const unsignedReasonOf = (row: { companyId: string; unsignedReason: string | null }) =>
  row.unsignedReason === null ? null : decrypt(row.unsignedReason, unsignedPlace(row.companyId));
export const hideUnsignedReason = (companyId: string, reason: string | null) =>
  reason === null ? null : encrypt(reason, unsignedPlace(companyId));
export const personName = (person: { firstName: string; lastName: string }) =>
  `${person.firstName} ${person.lastName}`;

export const vehicleName = (vehicle: { fleetNumber: string; plate: string }) =>
  `${vehicle.fleetNumber} ${vehicle.plate}`;

/** Every typed word has to be found somewhere in the trip. */
export const searchFilter = (search: string | undefined): Prisma.TripWhereInput[] =>
  (search?.split(/\s+/).filter((word) => word !== '') ?? []).map((word) => {
    const match = { contains: word, mode: 'insensitive' } as const;
    return {
      OR: [
        { member: { firstName: match } },
        { member: { lastName: match } },
        { pickupAddress: match },
        { dropoffAddress: match },
        { stops: { some: { address: match } } },
        { payerTripNumber: match },
        ...(/^\d{1,9}$/.test(word) ? [{ number: Number(word) }] : []),
      ],
    };
  });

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
    // Payers give every way its own number.
    payerTripNumber: null,
    payerMiles: null,
    stops: [],
  };
}

type PlanField =
  'memberId' | 'serviceDate' | 'willCall' | 'pickupTime' | 'windowMinutes' | 'appointmentTime';

/** Everything that does not depend on the passenger or the planned times. */
export function toDetailsData(
  companyId: string,
  { notes, stops, ...details }: Omit<TripInput, PlanField>,
) {
  return {
    columns: {
      ...details,
      notes: notes === null ? null : encrypt(notes, notesPlace(companyId)),
    },
    stops: stops.map((stop, index) => ({ ...stop, position: index + 1 })),
  };
}

/** Form values as database columns, and the stops as rows of their own table. */
export function toTripData(companyId: string, input: TripInput, rules: CompanyRules) {
  const { memberId, willCall, pickupTime, windowMinutes, appointmentTime, serviceDate, ...rest } =
    input;
  const { columns, stops } = toDetailsData(companyId, rest);
  return {
    columns: {
      ...columns,
      memberId,
      windowMinutes,
      serviceDate: new Date(serviceDate),
      ...plannedTimes(serviceDate, willCall ? null : pickupTime, windowMinutes, rules),
      appointmentAt:
        appointmentTime === null ? null : toMoment(serviceDate, appointmentTime, rules.timezone),
    },
    stops,
  };
}

/** What really happened, with the times on the clock of the company. */
export function toDoneValues(
  row: DoneRow,
  timezone: string,
): Pick<
  CorrectDetailsInput,
  | 'pickedUpAt'
  | 'droppedOffAt'
  | 'pickupOdometer'
  | 'dropoffOdometer'
  | 'unsignedReason'
  | 'driverId'
  | 'vehicleId'
  | 'noShowReasonId'
> {
  const textOf = (moment: Date | null) => (moment === null ? null : toLocalText(moment, timezone));
  return {
    pickedUpAt: textOf(row.pickedUpAt),
    droppedOffAt: textOf(row.droppedOffAt),
    pickupOdometer: row.pickupOdometer,
    dropoffOdometer: row.dropoffOdometer,
    unsignedReason: unsignedReasonOf(row),
    driverId: row.driverId,
    vehicleId: row.vehicleId,
    noShowReasonId: row.noShowReasonId,
  };
}

/** The changed times, odometer and crew in one short line for the history of the trip. */
export function doneChange(before: DoneRow, after: DoneRow, timezone: string): string | null {
  const timeOf = (row: DoneRow, moment: Date | null) => {
    if (moment === null) {
      return '–';
    }
    const { day, time } = toLocal(moment, timezone);
    return day === dayOf(row.serviceDate) ? time : `${day} ${time}`;
  };
  const timesOf = (row: DoneRow) =>
    `${timeOf(row, row.pickedUpAt)} – ${timeOf(row, row.droppedOffAt)}`;
  const odometerOf = (row: DoneRow) =>
    `${row.pickupOdometer ?? '–'} / ${row.dropoffOdometer ?? '–'}`;
  const changes = [timesOf, odometerOf, crewOf]
    .map((textOf) => [textOf(before), textOf(after)])
    .filter(([old, next]) => old !== next)
    .map((pair) => pair.join(' → '));
  return changes.length === 0 ? null : changes.join('. ');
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
    payerTripNumber: row.payerTripNumber,
    payerMiles: row.payerMiles?.toFixed(2) ?? null,
    escorts: row.escorts,
    careAttendants: row.careAttendants,
    notes: notesOf(row),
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

const PROTECTED = new Set(['notes', 'unsignedReason']);
export const hideNotes = (values: AuditValues): AuditValues =>
  Object.fromEntries(
    Object.entries(values).map(([name, value]) => [
      name,
      PROTECTED.has(name) && value !== null ? '[protected]' : value,
    ]),
  );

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
    payerTripNumber: row.payerTripNumber,
    payerMiles: row.payerMiles?.toFixed(2) ?? null,
    runId: row.runId,
    runName: row.run?.name ?? null,
    standingOrderId: row.standingOrderId,
    isOutside: row.isOutside,
    isCorrected: row._count.events > 0,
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
  // Everything before the start of the run is on the next day.
  const during = (time: string) => {
    const moment = toMoment(serviceDate, time, timezone);
    return moment < startsAt ? addMinutes(moment, 24 * 60) : moment;
  };
  return {
    serviceDate,
    status: run.status,
    attendants: run.attendants,
    startsAt,
    // A night run ends on the next day.
    endsAt: endsAt > startsAt ? endsAt : addMinutes(endsAt, 24 * 60),
    breaks: breaksInOrder(run.startTime, run.breaks).map(({ from, to }) => ({
      startsAt: during(from),
      endsAt: during(to),
    })),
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
