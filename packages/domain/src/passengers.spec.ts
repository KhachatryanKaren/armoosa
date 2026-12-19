import { describe, expect, it } from 'vitest';
import { passengerFinder, type KnownPassenger, type ListedPassenger } from './passengers.js';

const known = (id: string, change: Partial<KnownPassenger> = {}): KnownPassenger => ({
  id,
  firstName: 'Mary',
  lastName: 'Stone',
  memberNumber: null,
  birthDate: null,
  phones: [],
  ...change,
});
const listed = (change: Partial<ListedPassenger> = {}): ListedPassenger => ({
  firstName: 'MARY',
  lastName: 'stone',
  memberNumber: null,
  birthDate: null,
  phone: null,
  ...change,
});
const sure = { id: 'a', isSure: true };
const unsure = { id: 'a', isSure: false };

describe('a passenger of a list', () => {
  it.each<[string, KnownPassenger[], Partial<ListedPassenger>, unknown]>([
    ['nobody has the name', [known('a', { firstName: 'Ann' })], {}, 'NEW'],
    ['only the name fits', [known('a')], {}, unsure],
    ['two people have the name', [known('a'), known('b')], {}, 'SEVERAL'],
    [
      'the birth date fits',
      [known('a', { birthDate: '1950-01-02' }), known('b')],
      { birthDate: '1950-01-02' },
      sure,
    ],
    [
      'the birth date is another one',
      [known('a', { birthDate: '1950-01-02' })],
      { birthDate: '1951-01-02' },
      'NEW',
    ],
    ['the phone fits', [known('a', { phones: ['+18185550101'] })], { phone: '8185550101' }, sure],
    [
      'the number is another one',
      [known('a', { memberNumber: 'M-1' })],
      { memberNumber: 'M-2' },
      'NEW',
    ],
    ['the number fits', [known('a', { memberNumber: 'M-1' })], { memberNumber: 'm1' }, sure],
    [
      'the first name is short',
      [known('a', { memberNumber: 'M-1' })],
      { memberNumber: 'M-1', firstName: 'Mae' },
      unsure,
    ],
    [
      'the first name is short and the birth date fits',
      [known('a', { memberNumber: 'M-1', birthDate: '1950-01-02' })],
      { memberNumber: 'M-1', firstName: 'Mae', birthDate: '1950-01-02' },
      sure,
    ],
    [
      'a relative has the number',
      [known('a', { memberNumber: 'M-1', birthDate: '1950-01-02' })],
      { memberNumber: 'M-1', firstName: 'Tom', birthDate: '1980-01-02' },
      'OTHER_PERSON',
    ],
    [
      'the number belongs to somebody else',
      [known('a', { memberNumber: 'M-1' })],
      { memberNumber: 'M-1', firstName: 'Tom', lastName: 'Hill' },
      'OTHER_PERSON',
    ],
    [
      'a family shares the number',
      [known('a', { memberNumber: 'M-1' }), known('b', { memberNumber: 'M-1', firstName: 'Tom' })],
      { memberNumber: 'M-1' },
      sure,
    ],
    [
      'one person is saved twice',
      [known('a', { memberNumber: 'M-1' }), known('b', { memberNumber: 'M-1' })],
      { memberNumber: 'M-1' },
      'SEVERAL',
    ],
  ])('when %s', (_, saved, change, expected) => {
    expect(passengerFinder(saved).find(listed(change))).toEqual(expected);
  });

  it('is found again after it was added', () => {
    const finder = passengerFinder([]);
    expect(finder.find(listed({ memberNumber: 'M-1' }))).toBe('NEW');
    finder.add(known('a', { memberNumber: 'M-1' }));
    expect(finder.find(listed({ memberNumber: 'M-1' }))).toEqual(sure);
  });
});
