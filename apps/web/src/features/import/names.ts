import type { ImportKind } from '@armoosa/contracts';
import { fieldsOf } from '@/features/records/forms';

/** A column with the whole name of a person. The import divides it into the real fields. */
export const FULL_NAME = 'fullName';
export const LAST_NAME_FIRST = 'fullNameLastFirst';
export const isFullName = (field: string | undefined): boolean =>
  field === FULL_NAME || field === LAST_NAME_FIRST;

/** The fields that a whole name fills. */
export const NAME_PARTS: readonly string[] = ['firstName', 'middleName', 'lastName'];

const hasField = (kind: ImportKind, field: string) =>
  fieldsOf(kind).some(({ name }) => name === field);

export const hasPersonName = (kind: ImportKind): boolean =>
  hasField(kind, 'firstName') && hasField(kind, 'lastName');
export const hasMiddleName = (kind: ImportKind): boolean => hasField(kind, 'middleName');

export interface SplitName {
  readonly firstName: string;
  readonly middleName: string;
  readonly lastName: string;
  /** `false` when it can be divided in more than one way, so a person should look at it. */
  readonly isClear: boolean;
}

const SUFFIX = /^(jr|sr|ii|iii|iv)\.?$/i;
const INITIAL = /^\p{L}\.?$/u;
/** Words in front of a last name, for example in `Juan de la Cruz`. */
const LAST_NAME_STARTS = new Set(
  'al bin da das de del della den der di dos du el ibn la le san santa st st. van von'.split(' '),
);
const startsLastName = (word: string) => LAST_NAME_STARTS.has(word.toLowerCase());

const wordsOf = (text: string) => text.split(/\s+/).filter((word) => word !== '');

/** `Mary A.` is a first name with an initial. `Mary Ann` can be one first name, so it stays. */
function splitGiven(words: readonly string[]): { firstName: string; middleName: string } {
  const last = words.at(-1) ?? '';
  const hasInitial = words.length > 1 && INITIAL.test(last);
  return {
    firstName: (hasInitial ? words.slice(0, -1) : words).join(' '),
    middleName: hasInitial ? last : '',
  };
}

/** A comma always means that the last name is written first. */
export function splitName(text: string, lastNameFirst: boolean): SplitName {
  const parts = text.split(',').map(wordsOf);
  // `John Smith, Jr.` has a comma, but its names are in the usual order.
  const suffixes = parts
    .slice(1)
    .filter((words) => words.length === 1 && SUFFIX.test(words[0] ?? ''))
    .flat();
  const [first = [], ...others] = parts.filter(
    (words, index) =>
      words.length > 0 && !(index > 0 && words.length === 1 && SUFFIX.test(words[0] ?? '')),
  );
  const withSuffix = (words: readonly string[]) => [...words, ...suffixes].join(' ');

  if (others.length > 0) {
    return {
      ...splitGiven(others.flat()),
      lastName: withSuffix(first),
      isClear: others.length === 1,
    };
  }

  const words = [...first];
  while (words.length > 2 && SUFFIX.test(words.at(-1) ?? '')) {
    suffixes.unshift(words.pop() ?? '');
  }
  if (words.length < 2) {
    return { firstName: '', middleName: '', lastName: withSuffix(words), isClear: true };
  }
  if (lastNameFirst) {
    const end = words.findIndex((word) => !startsLastName(word)) + 1;
    const length = end > 0 && end < words.length ? end : 1;
    const given = words.slice(length);
    return {
      ...splitGiven(given),
      lastName: withSuffix(words.slice(0, length)),
      isClear:
        words.length === 2 || (length === 1 && given.length === 2 && INITIAL.test(given[1] ?? '')),
    };
  }
  const start = words.findIndex(
    (word, index) => index > 0 && index < words.length - 1 && startsLastName(word),
  );
  const length = start === -1 ? words.length - 1 : start;
  const isLastInitial = INITIAL.test(words.at(-1) ?? '');
  return {
    ...splitGiven(words.slice(0, length)),
    lastName: withSuffix(words.slice(length)),
    isClear:
      words.length === 2 || (words.length === 3 && INITIAL.test(words[1] ?? '') && !isLastInitial),
  };
}
