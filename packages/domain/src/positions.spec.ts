import { describe, expect, it } from 'vitest';
import { isDuringShift } from './positions.js';

const at = (time: string) => new Date(`2027-01-20T${time}:00Z`);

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
