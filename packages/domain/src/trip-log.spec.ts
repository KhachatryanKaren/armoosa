import { describe, expect, it } from 'vitest';
import { logGaps, odometerDoubt, odometerMiles, type LoggedTrip } from './trip-log.js';

const trip = (change: Partial<LoggedTrip> = {}): LoggedTrip => ({
  status: 'COMPLETED',
  hasDriver: true,
  hasVehicle: true,
  arrivedAt: '2027-01-20T16:55:00Z',
  pickedUpAt: '2027-01-20T17:00:00Z',
  droppedOffAt: '2027-01-20T17:30:00Z',
  pickupOdometer: 1200,
  dropoffOdometer: 1212,
  isSigned: true,
  ...change,
});

describe('trip log', () => {
  it('counts the miles between two readings', () => {
    expect(odometerMiles(1200, 1212)).toBe(12);
    expect(odometerMiles(1200, 1200)).toBe(0);
    expect(odometerMiles(1200, 1100)).toBeNull();
    expect(odometerMiles(null, 1212)).toBeNull();
  });

  it('asks again for a reading that looks wrong', () => {
    expect(odometerDoubt(null, 5)).toBeNull();
    expect(odometerDoubt(1200, 1700)).toBeNull();
    expect(odometerDoubt(1200, 1701)).toBe('too_high');
    expect(odometerDoubt(1200, 1199)).toBe('too_low');
  });

  it('finds what a payer can miss', () => {
    expect(logGaps(trip(), true)).toEqual([]);
    const empty = trip({
      hasDriver: false,
      hasVehicle: false,
      pickedUpAt: null,
      droppedOffAt: null,
      pickupOdometer: null,
      dropoffOdometer: null,
      isSigned: false,
    });
    expect(logGaps(empty, true)).toEqual([
      'driver',
      'vehicle',
      'pickupTime',
      'dropoffTime',
      'pickupOdometer',
      'dropoffOdometer',
      'signature',
    ]);
    expect(logGaps(empty, false)).not.toContain('pickupOdometer');
    expect(logGaps(trip({ dropoffOdometer: 1100 }), false)).toEqual(['odometerOrder']);
  });

  it('wants only the arrival of a no-show, and nothing of an open trip', () => {
    const missing = { arrivedAt: null, pickedUpAt: null, isSigned: false } as const;
    expect(logGaps(trip({ status: 'NO_SHOW', ...missing }), true)).toEqual(['arrival']);
    expect(logGaps(trip({ status: 'ON_BOARD', ...missing }), true)).toEqual([]);
  });
});
