import { IMPORT_KINDS, type ImportResult } from '@armoosa/contracts';
import { describe, expect, it } from 'vitest';
import messages from '../../../messages/en.json';
import { headOf, matchColumns, missingFields, withMatch } from './columns';
import { dayOrderOf, readDay } from './dates';
import { splitName } from './names';
import { groupProblems } from './problems';
import { shapeOf } from './shape';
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
    expect(
      missingFields(
        shapeOf(kind),
        matchColumns(headOf(table, shapeOf(kind), label), shapeOf(kind), label),
      ),
    ).toEqual([]);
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
    const head = headOf(table, shapeOf('members'), label);
    expect(head.firstRow).toBe(3);
    expect(head.columns.map(({ index, sample }) => [index, sample])).toEqual([
      [0, 'Stone'],
      [1, ''],
      [2, 'Mary'],
      [3, '2/3/50'],
      [4, 'Golden Plan'],
      [6, 'red'],
    ]);
    expect(matchColumns(head, shapeOf('members'), label)).toEqual({
      0: 'lastName',
      2: 'firstName',
      3: 'birthDate',
      4: 'payerId',
    });
  });

  it('name what is missing', () => {
    expect(missingFields(shapeOf('members'), { 0: 'lastName' })).toEqual(['firstName']);
    expect(missingFields(shapeOf('vehicles'), {})).toEqual(['fleetNumber', 'plate']);
  });
});

describe('a whole name', () => {
  const split = (text: string, lastNameFirst = false) => {
    const { firstName, middleName, lastName, isClear } = splitName(text, lastNameFirst);
    return [firstName, middleName, lastName, isClear];
  };

  it.each([
    ['Mary Stone', 'Mary', '', 'Stone', true],
    ['  Mary   Stone ', 'Mary', '', 'Stone', true],
    ['Stone, Mary', 'Mary', '', 'Stone', true],
    ['Stone,Mary A.', 'Mary', 'A.', 'Stone', true],
    ['de la Cruz, Juan', 'Juan', '', 'de la Cruz', true],
    ['Stone, Mary Ann', 'Mary Ann', '', 'Stone', true],
    ['Mary A Stone', 'Mary', 'A', 'Stone', true],
    ['J. Stone', 'J.', '', 'Stone', true],
    ['John Smith Jr.', 'John', '', 'Smith Jr.', true],
    ['John Smith, Jr.', 'John', '', 'Smith Jr.', true],
    ['Smith, John, III', 'John', '', 'Smith III', true],
    ['Smith Jr., John', 'John', '', 'Smith Jr.', true],
    ['Stone', '', '', 'Stone', true],
    ['Stone,', '', '', 'Stone', true],
    ['Mary Ann Stone', 'Mary Ann', '', 'Stone', false],
    ['Juan de la Cruz', 'Juan', '', 'de la Cruz', false],
    ['Stone, Mary, Ann', 'Mary Ann', '', 'Stone', false],
    ['Անի Պետրոսյան', 'Անի', '', 'Պետրոսյան', true],
  ])('%s', (text, ...expected) => {
    expect(split(text)).toEqual(expected);
  });

  it.each([
    ['Stone Mary', 'Mary', '', 'Stone', true],
    ['Stone Mary A.', 'Mary', 'A.', 'Stone', true],
    ['Stone Mary Ann', 'Mary Ann', '', 'Stone', false],
    ['de la Cruz Juan', 'Juan', '', 'de la Cruz', false],
    ['Smith John Jr', 'John', '', 'Smith Jr', true],
  ])('%s, with the last name first', (text, ...expected) => {
    expect(split(text, true)).toEqual(expected);
  });

  const read = (kind: 'members' | 'drivers', titles: string[], ...cells: string[][]) => {
    const table = { name: '', rows: [titles, ...cells] };
    const head = headOf(table, shapeOf(kind), label);
    const matches = matchColumns(head, shapeOf(kind), label);
    return { matches, rows: rowsOf(table, head, shapeOf(kind), matches, choice) };
  };

  it('fills the separate fields', () => {
    const members = read(
      'members',
      ['Patient name', 'DOB'],
      ['Stone, Mary A.', '2/3/50'],
      ['', ''],
    );
    expect(members.matches).toEqual({ 0: 'fullName', 1: 'birthDate' });
    expect(missingFields(shapeOf('members'), members.matches)).toEqual([]);
    expect(members.rows).toHaveLength(1);
    expect(members.rows[0]?.values).toMatchObject({
      firstName: 'Mary',
      middleName: 'A.',
      lastName: 'Stone',
      birthDate: '1950-02-03',
    });
    // A driver has no field for a middle name, so nothing gets lost.
    const drivers = read('drivers', ['Last, First', 'Phone'], ['Hill John B', '1']);
    expect(drivers.matches).toEqual({ 0: 'fullNameLastFirst', 1: 'phone' });
    expect(drivers.rows[0]?.values).toMatchObject({ firstName: 'John B', lastName: 'Hill' });
    expect(drivers.rows[0]?.values).not.toHaveProperty('fullName');
  });

  it('is not used next to separate names', () => {
    expect(read('members', ['Name', 'First name', 'Last name']).matches).toEqual({
      1: 'firstName',
      2: 'lastName',
    });
    const separate = { 0: 'firstName', 1: 'lastName', 2: 'phone' };
    expect(withMatch(separate, 3, 'fullName')).toEqual({ 2: 'phone', 3: 'fullName' });
    expect(withMatch({ 3: 'fullName' }, 3, 'fullNameLastFirst')).toEqual({
      3: 'fullNameLastFirst',
    });
    expect(withMatch({ 3: 'fullName' }, 0, 'lastName')).toEqual({ 0: 'lastName' });
    expect(withMatch(separate, 0, '')).toEqual({ 1: 'lastName', 2: 'phone' });
  });

  it('with one word is one problem', () => {
    const { rows } = read('members', ['Name'], ['Madonna']);
    const result = { problems: [{ row: 0, fields: { firstName: 'missing' } }] };
    expect(groupProblems(shapeOf('members'), { rows, result }, () => 'Madonna')).toEqual([
      { field: 'fullName', code: 'half_name', value: 'Madonna', rows: [2] },
    ]);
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
    const head = headOf(table, shapeOf('members'), label);
    const matches = matchColumns(head, shapeOf('members'), label);
    const rows = rowsOf(table, head, shapeOf('members'), matches, choice);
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

  it('can have several choices in one cell', () => {
    const table = {
      name: '',
      rows: [
        ['Number', 'What is true about the passenger'],
        ['A-1', 'Was moved on a stretcher, BED_CONFINED; hungry'],
      ],
    };
    const head = headOf(table, shapeOf('authorizations'), label);
    const matches = matchColumns(head, shapeOf('authorizations'), label);
    expect(
      rowsOf(table, head, shapeOf('authorizations'), matches, choice)[0]?.values,
    ).toMatchObject({
      number: 'A-1',
      ambulanceConditions: 'MOVED_BY_STRETCHER,BED_CONFINED,hungry',
      ambulanceReason: 'NO_AMBULANCE',
      isOwnNumber: false,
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
        shapeOf('members'),
        { rows: [row(1), row(3), row(4)], result: { problems } },
        (_, field) => values[field] ?? '',
      ),
    ).toEqual([
      { field: 'payerId', code: 'name_not_found', value: 'Golden Plan', rows: [4, 5] },
      { field: 'lastName', code: 'missing', value: '', rows: [5] },
      { field: 'weightLb', code: 'invalid', value: 'heavy', rows: [2] },
    ]);
  });
});
