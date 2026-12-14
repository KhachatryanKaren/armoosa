import { describe, expect, it } from 'vitest';
import { decrypt, encrypt } from './encryption.js';

describe('encryption', () => {
  it('returns the same text and never repeats itself', () => {
    const first = encrypt('Dialysis, Անի', 'company:members:medicalNotes');
    expect(first).not.toContain('Dialysis');
    expect(first).not.toBe(encrypt('Dialysis, Անի', 'company:members:medicalNotes'));
    expect(decrypt(first, 'company:members:medicalNotes')).toBe('Dialysis, Անի');
  });

  it('refuses a value that was moved or changed', () => {
    const sealed = encrypt('secret', 'company-a');
    expect(() => decrypt(sealed, 'company-b')).toThrow();
    const changed = `${sealed.slice(0, -2)}${sealed.endsWith('AA') ? 'BB' : 'AA'}`;
    expect(() => decrypt(changed, 'company-a')).toThrow();
    expect(() => decrypt('plain text', 'company-a')).toThrow();
  });
});
