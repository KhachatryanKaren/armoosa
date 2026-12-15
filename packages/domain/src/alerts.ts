import { addMinutes } from './time.js';
import { isLate, type TripStatus } from './trips.js';

/** The most urgent first. */
export const ALERT_KINDS = [
  'PROBLEM',
  'LATE',
  'APPOINTMENT_RISK',
  'PICKUP_SOON',
  'WILL_CALL',
  'NO_LOCATION',
] as const;
export type AlertKind = (typeof ALERT_KINDS)[number];

export interface AlertRules {
  readonly onTimeToleranceMinutes: number;
  /** Zero turns the warning off, like for the appointment. */
  readonly pickupSoonMinutes: number;
  readonly appointmentRiskMinutes: number;
  readonly willCallExpiryHours: number;
}

interface WatchedTrip {
  readonly status: TripStatus;
  readonly pickupAt: Date | null;
  readonly pickupUntil: Date | null;
  readonly appointmentAt: Date | null;
  /** When the passenger of a will-call was brought there. */
  readonly broughtAt: Date | null;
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
  const { status, pickupAt, pickupUntil, appointmentAt, broughtAt } = trip;
  const isSoon = (moment: Date, minutes: number) =>
    minutes > 0 && addMinutes(moment, -minutes) <= now;
  const alerts: TripAlert[] = [];
  if (pickupUntil !== null && isLate(trip, rules.onTimeToleranceMinutes, now)) {
    alerts.push({ kind: 'LATE', moment: pickupUntil });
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
  return alerts;
}

/** For sorting: the most urgent kind first, and in it the longest waiting. */
export const byUrgency = (a: TripAlert, b: TripAlert): number =>
  ALERT_KINDS.indexOf(a.kind) - ALERT_KINDS.indexOf(b.kind) ||
  a.moment.getTime() - b.moment.getTime();
