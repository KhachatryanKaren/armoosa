import { describe, expect, it } from 'vitest';
import messages from '../../../messages/en.json';
import { KNOWN_REASONS, readReasons } from './reasons';

describe('readReasons', () => {
  it('finds the codes of the payer', () => {
    expect(readReasons('CLP-22; CO-45 14.50; PR-3 -4.00; N130; CO-9999 1.00')).toEqual([
      { text: 'CLP-22', status: '22', isPatients: false },
      { text: 'CO-45 14.50', reason: '45', isPatients: false },
      { text: 'PR-3 -4.00', reason: '3', isPatients: true },
      { text: 'N130', isPatients: false },
      { text: 'CO-9999 1.00', isPatients: false },
    ]);
  });

  it('leaves the words of a person as they are', () => {
    expect(readReasons('CO-16, called them; ask Ann')).toEqual([
      { text: 'CO-16, called them', isPatients: false },
      { text: 'ask Ann', isPatients: false },
    ]);
    expect(readReasons('')).toEqual([]);
  });

  it('has a text for every code', () => {
    expect(Object.keys(messages.claims.reasons).sort()).toEqual([...KNOWN_REASONS].sort());
  });
});
