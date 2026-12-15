import { describe, expect, it } from 'vitest';
import { slugForAttempt, slugOf } from './new-company.js';

describe('company address', () => {
  it.each([
    ['City Transport', 'city-transport'],
    ['  Müller & Söhne, LLC. ', 'muller-sohne-llc'],
    ['Արմուսա', ''],
    [`${'a'.repeat(39)} b`, 'a'.repeat(39)],
  ])('turns "%s" into "%s"', (name, slug) => {
    expect(slugOf(name)).toBe(slug);
  });

  it('adds a random ending when the plain address cannot be used', () => {
    expect(slugForAttempt('City Transport', 0)).toBe('city-transport');
    expect(slugForAttempt('City Transport', 1)).toMatch(/^city-transport-[0-9a-f]{6}$/);
    expect(slugForAttempt('Register', 0)).toMatch(/^register-[0-9a-f]{6}$/);
    expect(slugForAttempt('Companies', 0)).toMatch(/^companies-[0-9a-f]{6}$/);
    expect(slugForAttempt('Արմուսա', 0)).toMatch(/^company-[0-9a-f]{6}$/);
  });
});
