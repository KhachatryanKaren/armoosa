import { describe, expect, it } from 'vitest';
import { driverSteps, isOpenForDriver } from './driver.js';
import { nextSteps, TRIP_STATUSES } from './trips.js';

describe('driver steps', () => {
  it('are always steps that the office could choose too', () => {
    for (const status of TRIP_STATUSES) {
      expect(nextSteps(status)).toEqual(expect.arrayContaining([...driverSteps(status)]));
    }
  });

  it('never cancel a trip, and end with the trip', () => {
    expect(TRIP_STATUSES.flatMap(driverSteps)).not.toContain('CANCELLED');
    expect(TRIP_STATUSES.filter(isOpenForDriver)).toEqual(
      TRIP_STATUSES.filter((status) => driverSteps(status).length > 0),
    );
  });
});
