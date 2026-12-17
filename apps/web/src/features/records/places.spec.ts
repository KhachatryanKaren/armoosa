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

  it('marks a bare number of a flat, so it does not look like a mistake', () => {
    const flat = (unit: string) => addressOf({ street: '1 Main St', unit });
    expect(flat('12')).toBe('1 Main St, #12');
    expect(flat('3B')).toBe('1 Main St, #3B');
    expect(flat('B')).toBe('1 Main St, #B');
    expect(flat('#12')).toBe('1 Main St, #12');
    expect(flat('Suite 300')).toBe('1 Main St, Suite 300');
  });

  it('never shows what kind of clinic it is', () => {
    expect(placeNameOf({ id, type: 'DIALYSIS' })).toBe('clinic');
    expect(placeNameOf({ id, type: 'HOSPITAL' })).toBe('hospital');
  });

  it('does not call an unknown address home', () => {
    const ride = {
      street: null,
      unit: null,
      city: null,
      state: null,
      zip: null,
      levelOfServiceId: null,
      payerId: null,
      escorts: 1,
      careAttendants: 0,
      names: {},
    };
    expect(rideOfMember(ride, String)).toMatchObject({ pickupLabel: '', escorts: 1 });
  });
});
