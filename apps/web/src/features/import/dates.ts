const MONTHS = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ');

/** A day like 46372 in a cell without a date format. These are the years 1954 to 2064. */
const SERIAL = /^[2-5]\d{4}$/;
const EXCEL_EPOCH = 25_569;
const NUMBERS = /^(\d{1,2})([/.-])(\d{1,2})\2(\d{2}|\d{4})$/;

export type DayOrder = 'month' | 'day';

/**
 * `03/04/2026` is March 4 in the United States. Another order is used only when the column proves
 * it: some first number is larger than 12, and no second one is.
 */
export function dayOrderOf(values: readonly string[]): DayOrder {
  const parts = values.flatMap((value) => {
    const match = NUMBERS.exec(dayPart(value));
    return match === null ? [] : [[Number(match[1]), Number(match[3])] as const];
  });
  return parts.some(([first]) => first > 12) && !parts.some(([, second]) => second > 12)
    ? 'day'
    : 'month';
}

/** Leaves out a time after the day. */
const dayPart = (value: string) =>
  value.trim().replace(/[T ,]+\d{1,2}:\d{2}(:\d{2}(\.\d+)?)?\s*([ap]\.?m\.?|z)?$/i, '');

/** `26` is 2026 and `85` is 1985. A year of birth is never in the future. */
function fullYear(year: string, isBirth: boolean): number {
  if (year.length === 4) {
    return Number(year);
  }
  const now = new Date().getFullYear();
  const recent = 2000 + Number(year);
  return recent > (isBirth ? now : now + 20) ? recent - 100 : recent;
}

function isoDay(year: number, month: number, day: number): string | null {
  const date = new Date(Date.UTC(year, month - 1, day));
  // The 31st of February would become a day in March.
  return date.getUTCMonth() === month - 1 && date.getUTCDate() === day
    ? date.toISOString().slice(0, 10)
    : null;
}

/** `YYYY-MM-DD`, or `null` when the text is not a day. */
export function readDay(
  value: string,
  { order, isBirth }: { order: DayOrder; isBirth: boolean },
): string | null {
  const text = dayPart(value);
  if (SERIAL.test(text)) {
    return new Date((Number(text) - EXCEL_EPOCH) * 86_400_000).toISOString().slice(0, 10);
  }
  const iso = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(text);
  if (iso !== null) {
    return isoDay(Number(iso[1]), Number(iso[2]), Number(iso[3]));
  }
  const numbers = NUMBERS.exec(text);
  if (numbers !== null) {
    const [, first, sign, second, year = ''] = numbers;
    // Dots are used only where the day comes first.
    const dayFirst = order === 'day' || sign === '.';
    const [month, day] = dayFirst ? [second, first] : [first, second];
    return isoDay(fullYear(year, isBirth), Number(month), Number(day));
  }
  // `Jan 5, 2026`, `January 5 2026` or `5-Jan-26`.
  const words = text.toLowerCase().split(/[\s,./-]+/);
  const month = words.findIndex((word) => MONTHS.includes(word.slice(0, 3)));
  const [day, year] = words.filter((_, index) => index !== month);
  return words.length === 3 &&
    month >= 0 &&
    /^\d{1,2}$/.test(day ?? '') &&
    /^(\d{2}|\d{4})$/.test(year ?? '')
    ? isoDay(
        fullYear(year ?? '', isBirth),
        MONTHS.indexOf((words[month] ?? '').slice(0, 3)) + 1,
        Number(day),
      )
    : null;
}
