import { describe, expect, it } from 'vitest';
import { postalAddress, unitText } from './addresses.js';

describe('addresses', () => {
  it('marks a bare number of a flat', () => {
    expect(['12', '3B', 'b', 'B12', '#12', 'Suite 300', 'Apt 4'].map(unitText)).toEqual([
      '#12',
      '#3B',
      '#b',
      '#B12',
      '#12',
      'Suite 300',
      'Apt 4',
    ]);
  });

  it('writes an address as on an envelope', () => {
    const address = {
      street: '1 Main St',
      unit: '12',
      city: 'Glendale',
      state: 'CA',
      zip: '91201',
    };
    expect(postalAddress(address)).toBe('1 Main St, #12\nGlendale, CA 91201');
    expect(postalAddress({ ...address, unit: null, state: null, zip: null })).toBe(
      '1 Main St\nGlendale',
    );
    expect(postalAddress({ ...address, street: null })).toBeNull();
  });
});
