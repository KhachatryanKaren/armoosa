import { describe, expect, it } from 'vitest';
import { createTotpSecret, matchingStep, stepAt, toBase32, totpCode, totpUri } from './totp.js';

describe('codes of authenticator apps', () => {
  // Test values of RFC 6238, shortened to six digits.
  const secret = toBase32(Buffer.from('12345678901234567890'));

  it.each([
    [59, '287082'],
    [1111111109, '081804'],
    [1111111111, '050471'],
    [1234567890, '005924'],
    [2000000000, '279037'],
    [20000000000, '353130'],
  ])('gives the published code at second %i', (seconds, code) => {
    expect(totpCode(secret, stepAt(seconds * 1000))).toBe(code);
  });

  it('accepts the code before and after, but nothing older', () => {
    const now = 1_700_000_000_000;
    const step = stepAt(now);
    for (const near of [step - 1, step, step + 1]) {
      expect(matchingStep(secret, totpCode(secret, near), 0, now)).toBe(near);
    }
    expect(matchingStep(secret, totpCode(secret, step - 2), 0, now)).toBeNull();
    expect(matchingStep(secret, totpCode(secret, step + 2), 0, now)).toBeNull();
  });

  it('does not accept a used code again', () => {
    const now = 1_700_000_000_000;
    const step = stepAt(now);
    expect(matchingStep(secret, totpCode(secret, step), step, now)).toBeNull();
    expect(matchingStep(secret, totpCode(secret, step + 1), step, now)).toBe(step + 1);
  });

  it('creates long secrets that differ', () => {
    expect(createTotpSecret()).toMatch(/^[A-Z2-7]{32}$/);
    expect(createTotpSecret()).not.toBe(createTotpSecret());
  });

  it('describes itself to the app', () => {
    expect(totpUri('ABC', 'a+b@example.com', 'Armoosa')).toBe(
      'otpauth://totp/Armoosa:a%2Bb%40example.com?secret=ABC&issuer=Armoosa',
    );
  });
});
