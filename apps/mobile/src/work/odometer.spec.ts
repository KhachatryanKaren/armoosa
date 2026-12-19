import type { DriverRun, DriverTrip } from '@armoosa/contracts';
import { describe, expect, it } from 'vitest';
import { checkOdometer, knownReadings } from './odometer';

const run = (startOdometer: number | null, readings: readonly (number | null)[] = []) =>
  ({
    shift: { startedAt: '', endedAt: null, startOdometer, inspected: [] },
    trips: readings.map((pickupOdometer) => ({
      pickupOdometer,
      dropoffOdometer: null,
    })) as unknown as DriverTrip[],
  }) as unknown as DriverRun;

describe('odometer', () => {
  it('knows the last reading of the run', () => {
    expect(knownReadings(run(null))).toEqual({ least: null, last: null });
    expect(knownReadings(run(1000, [1020, null, 1010]))).toEqual({ least: 1000, last: 1020 });
  });

  it('refuses what cannot be right, and only asks about the rest', () => {
    const known = { least: 1000, last: 1020 };
    expect(checkOdometer(' 1030 ', known)).toMatchObject({ value: 1030, problem: null });
    expect(checkOdometer('', known)).toMatchObject({ value: null, canRepeat: true });
    expect(checkOdometer('12a', known).canRepeat).toBe(false);
    expect(checkOdometer('3000000', known).canRepeat).toBe(false);
    expect(checkOdometer('999', known)).toMatchObject({ canRepeat: false });
    expect(checkOdometer('1010', known)).toMatchObject({ value: 1010, canRepeat: true });
    expect(checkOdometer('1010', known).problem).toContain('1020');
    expect(checkOdometer('9000', known).problem).toContain('1020');
    expect(checkOdometer('9000', { least: null, last: null }).problem).toBeNull();
  });
});
