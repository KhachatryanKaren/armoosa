import { IMPORT_KINDS, type ImportResult } from '@armoosa/contracts';
import { describe, expect, it } from 'vitest';
import messages from '../../../messages/en.json';
import { headOf, matchColumns, missingFields } from './columns';
import { dayOrderOf, readDay } from './dates';
import { groupProblems } from './problems';
import { rowsOf } from './values';

const label = (name: string) => (messages.fields as Record<string, string>)[name] ?? '';
const choice = (value: string) => (messages.choices as Record<string, string>)[value] ?? '';

describe('a day', () => {
  const day = (value: string, order: 'month' | 'day' = 'month', isBirth = false) =>
    readDay(value, { order, isBirth });

  it.each([
    ['2026-02-03', '2026-02-03'],
    ['2026-02-03T00:00', '2026-02-03'],
    ['2/3/2026', '2026-02-03'],
    ['02-03-26', '2026-02-03'],
    ['2/3/2026 5:30 PM', '2026-02-03'],
    ['03.02.2026', '2026-02-03'],
    ['Feb 3, 2026', '2026-02-03'],
    ['3-February-2026', '2026-02-03'],
    ['46056', '2026-02-03'],
    ['2/31/2026', null],
    ['13/13/2026', null],
    ['soon', null],
    ['Feb 2026', null],
    ['may be 5', null],
  ])('reads %s', (text, expected) => {
    expect(day(text)).toBe(expected);
  });

  it('never puts a birth into the future', () => {
    expect(day('2/3/45', 'month', true)).toBe('1945-02-03');
    expect(day('2/3/45')).toBe('2045-02-03');
  });

  it('uses another order only when the column proves it', () => {
    expect(dayOrderOf(['3/2/2026', '25/12/2026'])).toBe('day');
    expect(dayOrderOf(['3/2/2026', '12/25/2026'])).toBe('month');
    expect(dayOrderOf(['3/2/2026'])).toBe('month');
    expect(dayOrderOf(['25/12/2026', '12/25/2026'])).toBe('month');
    expect(day('3/2/2026', 'day')).toBe('2026-02-03');
  });
});

describe('the columns of a file', () => {
  it.each(IMPORT_KINDS)('match the titles of the empty file for %s', (kind) => {
    const titles = Object.keys(messages.fields).map(label);
    const table = { name: '', rows: [titles] };
    expect(missingFields(kind, matchColumns(headOf(table, kind, label), kind, label))).toEqual([]);
  });

  it('are found by usual titles, below a heading', () => {
    const table = {
      name: '',
      rows: [
        ['Client list 2026'],
        [],
        ['LAST NAME', 'First', 'first_name', 'D.O.B.', 'Insurance', '', 'Color'],
        ['Stone', '', 'Mary', '2/3/50', 'Golden Plan', '', 'red'],
      ],
    };
    const head = headOf(table, 'members', label);
    expect(head.firstRow).toBe(3);
    expect(head.columns.map(({ index, sample }) => [index, sample])).toEqual([
      [0, 'Stone'],
      [1, ''],
      [2, 'Mary'],
      [3, '2/3/50'],
      [4, 'Golden Plan'],
      [6, 'red'],
    ]);
    expect(matchColumns(head, 'members', label)).toEqual({
      0: 'lastName',
      2: 'firstName',
      3: 'birthDate',
      4: 'payerId',
    });
  });

  it('name what is missing', () => {
    expect(missingFields('members', { 0: 'lastName' })).toEqual(['firstName']);
    expect(missingFields('vehicles', {})).toEqual(['fleetNumber', 'plate']);
  });
});

describe('the rows of a file', () => {
  it('become values for the API, and wrong ones stay visible', () => {
    const table = {
      name: '',
      rows: [
        ['Last name', 'First name', 'Sex', 'ZIP code', 'Weight', 'Needs an attendant', 'Status'],
        ['Stone', 'Mary', 'f', '2139', '1,050', 'Yes', 'inactive'],
        [],
        ['Hill', 'John', '', '91201', 'heavy', 'maybe', ''],
      ],
    };
    const head = headOf(table, 'members', label);
    const matches = matchColumns(head, 'members', label);
    const rows = rowsOf(table, head, 'members', matches, choice);
    expect(rows.map(({ index }) => index)).toEqual([1, 3]);
    expect(rows[0]?.values).toMatchObject({
      lastName: 'Stone',
      sex: 'FEMALE',
      zip: '02139',
      weightLb: 1050,
      requiresAttendant: true,
      status: 'INACTIVE',
      escorts: 0,
    });
    expect(rows[1]?.values).toMatchObject({
      sex: 'UNKNOWN',
      weightLb: 'heavy',
      requiresAttendant: 'maybe',
      status: 'ACTIVE',
    });
  });

  it('show the same problem once', () => {
    const row = (index: number) => ({ index, values: {} });
    const problems: ImportResult['problems'] = [
      { row: 0, fields: { weightLb: 'invalid_type' } },
      { row: 1, fields: { payerId: 'name_not_found' } },
      { row: 2, fields: { payerId: 'name_not_found', lastName: 'missing' } },
    ];
    const values: Record<string, string> = { weightLb: 'heavy', payerId: 'Golden Plan' };
    expect(
      groupProblems(
        'members',
        { rows: [row(1), row(3), row(4)], result: { saved: 0, problems } },
        (_, field) => values[field] ?? '',
      ),
    ).toEqual([
      { field: 'payerId', code: 'name_not_found', value: 'Golden Plan', rows: [4, 5] },
      { field: 'lastName', code: 'missing', value: '', rows: [5] },
      { field: 'weightLb', code: 'invalid', value: 'heavy', rows: [2] },
    ]);
  });
});
