import { addMinutes } from './time.js';
import { isLate, type TripStatus } from './trips.js';

/** The most urgent first. */
export const ALERT_KINDS = [
  'PROBLEM',
  'STILL_LATE',
  'LATE',
  'APPOINTMENT_RISK',
  'READY_WAIT',
  'SPEED',
  'NOT_READ',
  'PICKUP_SOON',
  'WAY_BACK',
  'WILL_CALL',
  'NO_LOCATION',
] as const;
export type AlertKind = (typeof ALERT_KINDS)[number];

export interface AlertRules {
  readonly onTimeToleranceMinutes: number;
  /** Zero turns the warning off, like for the appointment. */
  readonly pickupSoonMinutes: number;
  readonly appointmentRiskMinutes: number;
  /** After the first alert of a late trip. Also zero: no second alert. */
  readonly lateRepeatMinutes: number;
  readonly willCallWaitMinutes: number;
  readonly willCallExpiryHours: number;
}

interface WatchedTrip {
  readonly status: TripStatus;
  readonly pickupAt: Date | null;
  readonly pickupUntil: Date | null;
  readonly appointmentAt: Date | null;
  /** When the passenger of a will-call was brought there. */
  readonly broughtAt: Date | null;
  /** When the passenger of a will-call said that they are ready. */
  readonly releasedAt: Date | null;
  readonly hasDriver: boolean;
  /** Only for a way back: when the passenger should have been taken there, but was not. */
  readonly missedAt: Date | null;
}

/** An alert belongs to its moment. When the plan changes, it is a new alert. */
export interface TripAlert {
  readonly kind: AlertKind;
  readonly moment: Date;
}

const BEFORE_LEAVING: readonly TripStatus[] = ['SCHEDULED', 'ASSIGNED'];
const BEFORE_BOARDING: readonly TripStatus[] = [...BEFORE_LEAVING, 'EN_ROUTE', 'ARRIVED'];

/** What needs attention on one trip right now. */
export function tripAlerts(trip: WatchedTrip, rules: AlertRules, now: Date): TripAlert[] {
  const { status, pickupAt, pickupUntil, appointmentAt, broughtAt, releasedAt, missedAt } = trip;
  const tolerance = rules.onTimeToleranceMinutes;
  const isSoon = (moment: Date, minutes: number) =>
    minutes > 0 && addMinutes(moment, -minutes) <= now;
  const alerts: TripAlert[] = [];
  if (pickupUntil !== null && isLate(trip, tolerance, now)) {
    // Another kind, so it also warns when somebody takes care of the first one already.
    const isRepeated =
      rules.lateRepeatMinutes > 0 && isLate(trip, tolerance + rules.lateRepeatMinutes, now);
    alerts.push({ kind: isRepeated ? 'STILL_LATE' : 'LATE', moment: pickupUntil });
  } else if (
    releasedAt !== null &&
    !trip.hasDriver &&
    BEFORE_LEAVING.includes(status) &&
    rules.willCallWaitMinutes > 0 &&
    addMinutes(releasedAt, rules.willCallWaitMinutes) <= now
  ) {
    alerts.push({ kind: 'READY_WAIT', moment: releasedAt });
  } else if (
    pickupAt !== null &&
    BEFORE_LEAVING.includes(status) &&
    isSoon(pickupAt, rules.pickupSoonMinutes)
  ) {
    alerts.push({ kind: 'PICKUP_SOON', moment: pickupAt });
  }
  if (
    appointmentAt !== null &&
    BEFORE_BOARDING.includes(status) &&
    isSoon(appointmentAt, rules.appointmentRiskMinutes)
  ) {
    alerts.push({ kind: 'APPOINTMENT_RISK', moment: appointmentAt });
  }
  if (
    status === 'WILL_CALL' &&
    broughtAt !== null &&
    addMinutes(broughtAt, rules.willCallExpiryHours * 60) <= now
  ) {
    alerts.push({ kind: 'WILL_CALL', moment: broughtAt });
  }
  // Without it a driver goes to the clinic for somebody who is not there.
  if (missedAt !== null && (status === 'WILL_CALL' || BEFORE_LEAVING.includes(status))) {
    alerts.push({ kind: 'WAY_BACK', moment: missedAt });
  }
  return alerts;
}

/** A driver who is driving or helps a passenger cannot read at once. */
const READING_MINUTES = 10;
/** Nearer than this, a driver may already go to the wrong place. */
const READ_BEFORE_MINUTES = 60;

interface UnreadRun {
  /** When the plan was changed last. */
  readonly changedAt: Date;
  readonly isOnShift: boolean;
  /** Of the trips that are still planned, and of cancelled ones: nobody should drive there. */
  readonly pickups: readonly Date[];
}

/** Whether somebody has to call a driver who has not read the last change. */
export const needsCall = ({ changedAt, isOnShift, pickups }: UnreadRun, now: Date): boolean =>
  addMinutes(changedAt, READING_MINUTES) <= now &&
  (isOnShift ||
    pickups.some(
      (pickup) => Math.abs(pickup.getTime() - now.getTime()) <= READ_BEFORE_MINUTES * 60_000,
    ));

/** For sorting: the most urgent kind first, and in it the longest waiting. */
export const byUrgency = (a: TripAlert, b: TripAlert): number =>
  ALERT_KINDS.indexOf(a.kind) - ALERT_KINDS.indexOf(b.kind) ||
  a.moment.getTime() - b.moment.getTime();
