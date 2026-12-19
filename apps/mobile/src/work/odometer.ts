import type { DriverRun } from '@armoosa/contracts';
import { MOST_ODOMETER, odometerDoubt } from '@armoosa/domain';
import { texts } from '../texts';

export interface KnownReadings {
  /** The server refuses less than this. */
  readonly least: number | null;
  /** The last reading on this run. Less can still be right, for example after a typing mistake. */
  readonly last: number | null;
}

export function knownReadings({ shift, trips }: DriverRun): KnownReadings {
  const least = shift?.startOdometer ?? null;
  const all = [least, ...trips.flatMap((trip) => [trip.pickupOdometer, trip.dropoffOdometer])];
  const read = all.filter((value) => value !== null);
  return { least, last: read.length === 0 ? null : Math.max(...read) };
}

interface CheckedOdometer {
  readonly value: number | null;
  readonly problem: string | null;
  /** The driver can press again and go on with it. */
  readonly canRepeat: boolean;
}

export function checkOdometer(typed: string, { least, last }: KnownReadings): CheckedOdometer {
  const text = typed.trim();
  if (text === '') {
    return { value: null, problem: texts.odometer.empty, canRepeat: true };
  }
  const value = Number(text);
  if (!/^\d{1,7}$/.test(text) || value > MOST_ODOMETER) {
    return { value: null, problem: texts.odometer.wrong, canRepeat: false };
  }
  if (least !== null && value < least) {
    return { value, problem: texts.odometer.tooLow(least), canRepeat: false };
  }
  const doubt = odometerDoubt(last, value);
  return {
    value,
    problem: doubt !== null && last !== null ? texts.odometer.doubt(last) : null,
    canRepeat: true,
  };
}
