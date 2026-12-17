import { recordDefinition, type ImportKind } from '@armoosa/contracts';
import { z } from 'zod';
import { fieldsOf, fromFormValues, toFormValues, type FieldSpec } from '@/features/records/forms';
import type { Table } from '@/lib/table/read-table';
import type { Matches, TableHead } from './columns';
import { dayOrderOf, readDay } from './dates';
import { hasMiddleName, isFullName, LAST_NAME_FIRST, splitName, type SplitName } from './names';

const YES = new Set(['yes', 'y', 'true', '1', 'x', 'on']);
const NO = new Set(['no', 'n', 'false', '0', 'off']);
const SHORT_SEX: Readonly<Record<string, string>> = { f: 'FEMALE', m: 'MALE', u: 'UNKNOWN' };

const plain = (text: string) =>
  text
    .toLowerCase()
    .replace(/[\s_-]+/g, ' ')
    .trim();

export interface ImportRow {
  /** Index in the table of the file. */
  readonly index: number;
  readonly values: Readonly<Record<string, unknown>>;
  /** How a whole name was divided, when the file has no separate names. */
  readonly name?: SplitName & { readonly text: string };
}

/** Turns the text of a cell into what the API expects. */
type Reader = (text: string) => unknown;

/**
 * A text that does not fit stays as it is, so the check names it as a problem.
 * Nothing is ever left out silently.
 */
function readerOf(
  kind: ImportKind,
  { name, type, options }: FieldSpec,
  column: readonly string[],
  choiceText: (value: string) => string,
): Reader {
  switch (type) {
    case 'number': {
      return (text) => {
        const value = Number(text.replace(/(\d),(?=\d{3}(\D|$))/g, '$1'));
        return Number.isFinite(value) ? value : text;
      };
    }
    case 'money':
      return (text) => text.replace(/[$\s,]/g, '');
    case 'date': {
      const order = dayOrderOf(column);
      return (text) => readDay(text, { order, isBirth: name === 'birthDate' }) ?? text;
    }
    case 'check':
      return (text) => YES.has(plain(text)) || (NO.has(plain(text)) ? false : text);
    case 'choice': {
      const schema = recordDefinition(kind).input.shape[name];
      const options = schema instanceof z.ZodEnum ? schema.options.map(String) : [];
      const known = new Map([
        ...(name === 'sex' ? Object.entries(SHORT_SEX) : []),
        ...options.flatMap((option): [string, string][] => [
          [plain(option), option],
          [plain(choiceText(option)), option],
        ]),
      ]);
      return (text) => known.get(plain(text)) ?? text;
    }
    case 'several': {
      const known = new Map(
        (options ?? []).flatMap((option): [string, string][] => [
          [plain(option), option],
          [plain(choiceText(option)), option],
        ]),
      );
      return (text) =>
        text
          .split(/[,;]/)
          .map((part) => known.get(plain(part)) ?? part.trim())
          .join(',');
    }
    default:
      // Excel drops the zero at the start of `02139` when it takes it for a number.
      return name === 'zip'
        ? (text) => (/^\d{3,4}$/.test(text) ? text.padStart(5, '0') : text)
        : String;
  }
}

/** Empty cells and fields without a column get the usual values of a new record. */
export function rowsOf(
  { rows }: Table,
  { firstRow }: TableHead,
  kind: ImportKind,
  matches: Matches,
  choiceText: (value: string) => string,
): ImportRow[] {
  const usual = fromFormValues(kind, toFormValues(kind));
  const filled = rows.flatMap((cells, index) =>
    index >= firstRow && cells.some((text) => text !== '') ? [{ cells, index }] : [],
  );
  const readers = fieldsOf(kind).flatMap((spec) => {
    const column = Object.keys(matches)
      .map(Number)
      .find((index) => matches[index] === spec.name);
    if (column === undefined) {
      return [];
    }
    const texts = filled.map(({ cells }) => cells[column] ?? '');
    return [{ name: spec.name, column, read: readerOf(kind, spec, texts, choiceText) }];
  });
  const nameColumn = Object.keys(matches)
    .map(Number)
    .find((index) => isFullName(matches[index]));
  const nameOf = (cells: readonly string[]): ImportRow['name'] => {
    const text = nameColumn === undefined ? '' : (cells[nameColumn] ?? '').trim();
    if (nameColumn === undefined || text === '') {
      return undefined;
    }
    const name = splitName(text, matches[nameColumn] === LAST_NAME_FIRST);
    return hasMiddleName(kind) || name.middleName === ''
      ? { ...name, text }
      : { ...name, text, firstName: `${name.firstName} ${name.middleName}`, middleName: '' };
  };
  return filled.map(({ cells, index }) => {
    const name = nameOf(cells);
    return {
      index,
      ...(name !== undefined && { name }),
      values: {
        ...usual,
        ...(name !== undefined && namesOf(name)),
        ...Object.fromEntries(
          readers.flatMap(({ name, column, read }) => {
            const text = cells[column] ?? '';
            return text === '' ? [] : [[name, read(text)]];
          }),
        ),
      },
    };
  });
}

/** An empty part stays away, so the check names it as missing. */
const namesOf = ({ firstName, middleName, lastName }: SplitName) =>
  Object.fromEntries(
    Object.entries({ firstName, middleName, lastName }).filter(([, part]) => part !== ''),
  );
