import { describe, expect, it } from 'vitest';
import { fasterThan, isDuringShift, lastSpeeding, speedIn } from './positions.js';

const at = (time: string) => new Date(`2027-01-20T${time}:00Z`);

describe('speed', () => {
  const fast = (time: string, speed: number) => ({ recordedAt: at(time), speed });

  it('is shown in miles or kilometers in an hour', () => {
    expect(speedIn(35.76, 'MILE')).toBe(80);
    expect(speedIn(25, 'KILOMETER')).toBe(90);
    // Exactly the limit is not too fast, also after rounding.
    expect(speedIn(fasterThan(80, 'MILE') - 0.01, 'MILE')).toBe(80);
    expect(speedIn(fasterThan(80, 'MILE'), 'MILE')).toBe(81);
  });

  it('is one alert while fast positions follow each other, and it ends after half an hour', () => {
    const positions = [fast('08:00', 45), fast('09:00', 38), fast('09:20', 41), fast('09:45', 39)];
    expect(lastSpeeding(positions, at('09:50'))).toEqual({ since: at('09:00'), top: 41 });
    expect(lastSpeeding(positions, at('10:15'))).toEqual({ since: at('09:00'), top: 41 });
    expect(lastSpeeding(positions, at('10:16'))).toBeNull();
    expect(lastSpeeding([], at('10:00'))).toBeNull();
  });
});

describe('positions', () => {
  it('belong only to the shift', () => {
    const shift = { startedAt: at('06:00'), endedAt: at('14:00') };
    expect(isDuringShift(at('05:59'), shift)).toBe(false);
    expect(isDuringShift(at('06:00'), shift)).toBe(true);
    expect(isDuringShift(at('14:00'), shift)).toBe(true);
    expect(isDuringShift(at('14:01'), shift)).toBe(false);
  });

  it('stop after 16 hours when the driver forgets to finish the shift', () => {
    const shift = { startedAt: at('06:00'), endedAt: null };
    expect(isDuringShift(at('22:00'), shift)).toBe(true);
    expect(isDuringShift(at('22:01'), shift)).toBe(false);
  });
});
