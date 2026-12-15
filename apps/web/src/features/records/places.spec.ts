import { describe, expect, it } from 'vitest';
import { addressOf, placeNameOf, rideOfMember } from './places';

const id = '0197c8a0-0000-7000-8000-000000000000';

describe('places', () => {
  it('writes an address in one line without empty parts', () => {
    const item = {
      id,
      street: '1 Main St',
      unit: null,
      city: 'Glendale',
      state: 'CA',
      zip: '91201',
    };
    expect(addressOf(item)).toBe('1 Main St, Glendale, CA 91201');
    expect(addressOf({ id })).toBe('');
  });

  it('never shows what kind of clinic it is', () => {
    expect(placeNameOf({ id, type: 'DIALYSIS' })).toBe('clinic');
    expect(placeNameOf({ id, type: 'HOSPITAL' })).toBe('hospital');
  });

  it('does not call an unknown address home', () => {
    expect(rideOfMember({ id, escorts: 1 }, String)).toMatchObject({ pickupLabel: '', escorts: 1 });
  });
});
