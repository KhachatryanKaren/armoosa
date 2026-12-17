import type { FieldSpec } from '@/features/records/forms';
import type { Table } from '@/lib/table/read-table';
import { FULL_NAME, hasPersonName, isFullName, LAST_NAME_FIRST, NAME_PARTS } from './names';
import type { ImportShape } from './shape';

/** Titles of a column with the whole name. The same words are other fields in other tables. */
const FULL_NAME_TITLES: Readonly<Record<string, readonly string[]>> = {
  [FULL_NAME]: [
    'fullname',
    'name',
    'member',
    'membername',
    'patient',
    'patientname',
    'client',
    'clientname',
    'passenger',
    'passengername',
    'rider',
    'ridername',
    'driver',
    'drivername',
    'employeename',
    'firstlast',
    'firstnamelastname',
    'firstandlastname',
  ],
  [LAST_NAME_FIRST]: ['lastfirst', 'lastnamefirstname', 'lastnamefirst', 'namelastfirst'],
};

/** A title without spaces and signs: `D.O.B.` is `dob`. */
export const plain = (title: string) => title.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

export interface TableColumn {
  readonly index: number;
  readonly title: string;
  /** The first value, so that a person recognizes the column. */
  readonly sample: string;
}

export interface TableHead {
  readonly columns: readonly TableColumn[];
  /** Index of the first row with values. */
  readonly firstRow: number;
}

/** For every column of the file the name of our field, or nothing. */
export type Matches = Readonly<Record<number, string>>;
type LabelOf = (field: string) => string;

/** The field with this title. The exact name always wins over another usual title. */
function fieldCalled(
  title: string,
  { alsoCalled }: ImportShape,
  specs: readonly FieldSpec[],
  labelOf: LabelOf,
) {
  const wanted = plain(title);
  return wanted === ''
    ? undefined
    : (specs.find(({ name }) => plain(labelOf(name)) === wanted || plain(name) === wanted) ??
        specs.find(({ name }) => alsoCalled[name]?.includes(wanted) === true));
}

/** Like `fieldCalled`, for the whole name of a person. */
function fullNameCalled(title: string, shape: ImportShape): string | undefined {
  return hasPersonName(shape)
    ? Object.keys(FULL_NAME_TITLES).find((name) => FULL_NAME_TITLES[name]?.includes(plain(title)))
    : undefined;
}

/** Some files start with a name or an empty line, so the titles are where most of them fit. */
const ROWS_TO_SEARCH = 10;

export function headOf({ rows }: Table, shape: ImportShape, labelOf: LabelOf): TableHead {
  let best = { index: rows.findIndex((row) => row.length > 0), found: 0 };
  rows.slice(0, ROWS_TO_SEARCH).forEach((row, index) => {
    const found = row.filter(
      (title) =>
        fieldCalled(title, shape, shape.fields, labelOf) !== undefined ||
        fullNameCalled(title, shape) !== undefined,
    ).length;
    if (found > best.found) {
      best = { index, found };
    }
  });
  const firstRow = best.index + 1;
  const values = rows.slice(firstRow);
  const width = Math.max(...rows.slice(best.index).map((row) => row.length));
  const columns = Array.from({ length: width }, (_, index) => ({
    index,
    title: rows[best.index]?.[index] ?? '',
    sample: values.find((row) => (row[index] ?? '') !== '')?.[index] ?? '',
  }));
  return {
    firstRow,
    columns: columns.filter(({ title, sample }) => title !== '' || sample !== ''),
  };
}

/** A first guess. Every field is used only once. */
export function matchColumns(
  { columns }: TableHead,
  shape: ImportShape,
  labelOf: LabelOf,
): Matches {
  const matches: Record<number, string> = {};
  let left = shape.fields;
  for (const { index, title } of columns) {
    const spec = fieldCalled(title, shape, left, labelOf);
    if (spec !== undefined) {
      matches[index] = spec.name;
      left = left.filter((other) => other !== spec);
    }
  }
  // Separate columns for the first and last name are always better than a whole name.
  const used = Object.values(matches);
  const fullName = columns.find(
    ({ index, title }) =>
      matches[index] === undefined && fullNameCalled(title, shape) !== undefined,
  );
  if (fullName !== undefined && !NAME_PARTS.some((name) => used.includes(name))) {
    matches[fullName.index] = fullNameCalled(fullName.title, shape) ?? FULL_NAME;
  }
  return matches;
}

/** A field belongs to one column, and a whole name takes the place of its parts. */
export function withMatch(matches: Matches, index: number, field: string): Matches {
  const isReplaced = (other: string) =>
    other === field ||
    (isFullName(field) && (isFullName(other) || NAME_PARTS.includes(other))) ||
    (NAME_PARTS.includes(field) && isFullName(other));
  const others = Object.entries(matches).filter(
    ([key, name]) => Number(key) !== index && !isReplaced(name),
  );
  return Object.fromEntries(field === '' ? others : [...others, [index, field]]);
}

export function missingFields({ needed }: ImportShape, matches: Matches): string[] {
  const chosen = Object.values(matches);
  const used = chosen.some(isFullName) ? [...chosen, ...NAME_PARTS] : chosen;
  return needed.filter((name) => !used.includes(name));
}
