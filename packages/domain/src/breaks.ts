/** More than anybody needs in one working day. */
export const MAX_BREAKS = 4;

/** One break, `12:00-12:30` on the clock of the company. */
const BREAK = /^((?:[01]\d|2[0-3]):[0-5]\d)-((?:[01]\d|2[0-3]):[0-5]\d)$/;
const DAY_MINUTES = 24 * 60;

export interface Break {
  readonly from: string;
  readonly to: string;
}

/** `null` when a part is missing or is not a time. */
export function parseBreak(text: string): Break | null {
  const [, from, to] = BREAK.exec(text) ?? [];
  return from === undefined || to === undefined ? null : { from, to };
}

function minutesOf(time: string): number {
  const [hours = 0, minutes = 0] = time.split(':').map(Number);
  return hours * 60 + minutes;
}

/** Minutes from the start of the run. A time before the start is on the next day. */
const minutesInto = (startTime: string, time: string) =>
  (minutesOf(time) - minutesOf(startTime) + DAY_MINUTES) % DAY_MINUTES;

/** The breaks in the order of the working day, also when it goes on after midnight. */
export const breaksInOrder = (startTime: string, breaks: readonly string[]): Break[] =>
  breaks
    .map(parseBreak)
    .filter((one) => one !== null)
    .sort((a, b) => minutesInto(startTime, a.from) - minutesInto(startTime, b.from));

/** The same as they are saved, for example `12:00-12:30`. */
export const sortBreaks = (startTime: string, breaks: readonly string[]): string[] =>
  breaksInOrder(startTime, breaks).map(({ from, to }) => `${from}-${to}`);

export type BreakProblem = 'break_incomplete' | 'break_outside_hours' | 'breaks_overlap';

/** What is wrong with the breaks of a run. An end before the start of the run is the next day. */
export function breakProblem(
  startTime: string,
  endTime: string,
  breaks: readonly string[],
): BreakProblem | null {
  const inOrder = breaksInOrder(startTime, breaks);
  if (inOrder.length < breaks.length) {
    return 'break_incomplete';
  }
  // The same start and end is a whole day.
  const length = minutesInto(startTime, endTime) || DAY_MINUTES;
  const parts = inOrder.map(({ from, to }) => ({
    from: minutesInto(startTime, from),
    to: minutesInto(startTime, to) || DAY_MINUTES,
  }));
  if (parts.some(({ from, to }) => from >= to || to > length)) {
    return 'break_outside_hours';
  }
  return parts.some(({ from }, index) => from < (parts[index - 1]?.to ?? 0))
    ? 'breaks_overlap'
    : null;
}
