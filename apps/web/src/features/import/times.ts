/** Parts of a day as Excel saves a time in a cell without a time format. */
const FRACTION = /^0?\.\d+$/;

const pad = (value: number) => String(value).padStart(2, '0');

/** `HH:mm` on a clock with 24 hours, or `null` when the text is not a time. A day before it is left out. */
export function readTime(value: string): string | null {
  const text = value.trim().toLowerCase();
  if (FRACTION.test(text)) {
    const minutes = Math.round(Number(text) * 1440) % 1440;
    return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
  }
  // `0930`, `930`, `9:30`, `9:30:00 AM`, `9 am`, `1/5/2026 9:30 AM` or `2026-01-05T09:30`.
  const match =
    /^(?:.*\d[T ,]+)?(\d{1,2})(?::?(\d{2}))?(?::\d{2}(?:\.\d+)?)?\s*(?:([ap])\.?(?:m\.?)?)?$/i.exec(
      text,
    );
  if (match === null) {
    return null;
  }
  const [, first = '', minutes, half] = match;
  // A bare `9` can be anything.
  if (minutes === undefined && half === undefined) {
    return null;
  }
  const hours = half === undefined ? Number(first) : (Number(first) % 12) + (half === 'p' ? 12 : 0);
  const isRight =
    hours < 24 && Number(minutes ?? 0) < 60 && (half === undefined || Number(first) <= 12);
  return isRight ? `${pad(hours)}:${minutes ?? '00'}` : null;
}
