import type { TripStatus } from './trips.js';

/** The highest reading that can be right. */
export const MOST_ODOMETER = 2_000_000;
/** More miles than this between two readings are almost always a typing mistake. */
const UNLIKELY_MILES = 500;

/** One sheet for each run, so a week is already many pages. */
export const MOST_LOG_DAYS = 7;

type Reading = number | null;

export const isOdometerTooLow = (before: Reading, after: Reading): boolean =>
  before !== null && after !== null && after < before;

/** What the driver is asked before a reading is saved. It can still be right. */
export function odometerDoubt(before: Reading, after: number): 'too_low' | 'too_high' | null {
  if (before === null) return null;
  if (after < before) return 'too_low';
  return after - before > UNLIKELY_MILES ? 'too_high' : null;
}

/** Miles with the passenger by the two readings of the odometer. `null` when they say nothing. */
export const odometerMiles = (pickup: Reading, dropoff: Reading): number | null =>
  pickup === null || dropoff === null || dropoff < pickup ? null : dropoff - pickup;

export const LOG_GAPS = [
  'driver',
  'vehicle',
  'arrival',
  'pickupTime',
  'dropoffTime',
  'pickupOdometer',
  'dropoffOdometer',
  'odometerOrder',
  'signature',
] as const;
export type LogGap = (typeof LOG_GAPS)[number];

export interface LoggedTrip {
  readonly status: TripStatus;
  readonly hasDriver: boolean;
  readonly hasVehicle: boolean;
  readonly arrivedAt: string | null;
  readonly pickedUpAt: string | null;
  readonly droppedOffAt: string | null;
  readonly pickupOdometer: Reading;
  readonly dropoffOdometer: Reading;
  /** Somebody signed, or the log says why not. */
  readonly isSigned: boolean;
}

/**
 * What a payer can miss in the log of a finished trip. A trip that still goes on has no gaps,
 * because its fields are filled in later.
 */
export function logGaps(trip: LoggedTrip, needsOdometer: boolean): LogGap[] {
  if (trip.status !== 'COMPLETED' && trip.status !== 'NO_SHOW') return [];
  const gaps: LogGap[] = [];
  if (!trip.hasDriver) gaps.push('driver');
  if (!trip.hasVehicle) gaps.push('vehicle');
  if (trip.status === 'NO_SHOW') {
    if (trip.arrivedAt === null) gaps.push('arrival');
    return gaps;
  }
  if (trip.pickedUpAt === null) gaps.push('pickupTime');
  if (trip.droppedOffAt === null) gaps.push('dropoffTime');
  if (needsOdometer) {
    if (trip.pickupOdometer === null) gaps.push('pickupOdometer');
    if (trip.dropoffOdometer === null) gaps.push('dropoffOdometer');
  }
  if (isOdometerTooLow(trip.pickupOdometer, trip.dropoffOdometer)) gaps.push('odometerOrder');
  if (!trip.isSigned) gaps.push('signature');
  return gaps;
}
