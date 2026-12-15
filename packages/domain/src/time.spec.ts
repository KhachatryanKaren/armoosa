import { describe, expect, it } from 'vitest';
import { toLocal, toMoment } from './time.js';

const LA = 'America/Los_Angeles';

describe('time', () => {
  it.each([
    ['winter', '2026-12-15', '09:30', LA, '2026-12-15T17:30:00.000Z'],
    ['summer', '2026-07-01', '09:30', LA, '2026-07-01T16:30:00.000Z'],
    ['east of UTC', '2026-12-15', '00:30', 'Asia/Yerevan', '2026-12-14T20:30:00.000Z'],
    ['half-hour offset', '2026-12-15', '09:30', 'Asia/Kolkata', '2026-12-15T04:00:00.000Z'],
    ['skipped by daylight saving', '2026-03-08', '02:30', LA, '2026-03-08T10:30:00.000Z'],
    ['repeated by daylight saving', '2026-11-01', '01:30', LA, '2026-11-01T08:30:00.000Z'],
    ['after the change of clocks', '2026-11-01', '09:00', LA, '2026-11-01T17:00:00.000Z'],
  ])('finds the moment: %s', (_, day, time, timezone, expected) => {
    expect(toMoment(day, time, timezone).toISOString()).toBe(expected);
  });

  it('turns every hour of a year back into the same clock time', () => {
    for (let hour = 0; hour < 365 * 24; hour += 7) {
      const moment = new Date(Date.UTC(2026, 0, 1, hour, 15));
      const { day, time } = toLocal(moment, LA);
      const again = toLocal(toMoment(day, time, LA), LA);
      expect(again).toEqual({ day, time });
    }
  });
});
