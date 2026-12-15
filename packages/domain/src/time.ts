const MINUTE_MS = 60_000;

/** Creating a formatter is slow, so there is one for each timezone. */
const formatters = new Map<string, Intl.DateTimeFormat>();

function formatterOf(timezone: string): Intl.DateTimeFormat {
  const known = formatters.get(timezone);
  if (known !== undefined) {
    return known;
  }
  const created = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
  });
  formatters.set(timezone, created);
  return created;
}

/** How far the timezone is ahead of UTC at this moment, in milliseconds. */
function offsetAt(moment: number, timezone: string): number {
  const parts = formatterOf(timezone).formatToParts(moment);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((candidate) => candidate.type === type)?.value);
  const local = Date.UTC(
    part('year'),
    part('month') - 1,
    part('day'),
    part('hour'),
    part('minute'),
    part('second'),
  );
  return local - Math.floor(moment / 1000) * 1000;
}

/**
 * The moment when the clocks of the timezone show this day (`YYYY-MM-DD`) and time (`HH:mm`).
 * A time skipped by daylight saving moves forward by one hour. A repeated time is the first one.
 */
export function toMoment(day: string, time: string, timezone: string): Date {
  const local = Date.parse(`${day}T${time}:00Z`);
  const before = local - offsetAt(local - 24 * 60 * MINUTE_MS, timezone);
  const after = local - offsetAt(local + 24 * 60 * MINUTE_MS, timezone);
  const fits = [before, after].filter((moment) => moment + offsetAt(moment, timezone) === local);
  return new Date(fits.length > 0 ? Math.min(...fits) : Math.max(before, after));
}

/** Clock of the timezone at this moment, as a day and a time. */
export function toLocal(moment: Date, timezone: string): { day: string; time: string } {
  const text = new Date(moment.getTime() + offsetAt(moment.getTime(), timezone)).toISOString();
  return { day: text.slice(0, 10), time: text.slice(11, 16) };
}

/** Clock of the timezone as one text, `YYYY-MM-DDTHH:mm`, as a date and time field needs it. */
export function toLocalText(moment: Date, timezone: string): string {
  const { day, time } = toLocal(moment, timezone);
  return `${day}T${time}`;
}

export function addMinutes(moment: Date, minutes: number): Date {
  return new Date(moment.getTime() + minutes * MINUTE_MS);
}
