/** A forgotten shift must not record the free time of the driver. No shift is longer than this. */
export const MOST_RECORDING_MS = 16 * 60 * 60 * 1000;

/** Positions in one request. The rest follows in the next one. */
export const MOST_POSITIONS = 200;

/** A standing phone still sends a position every five minutes, so two were lost after this. */
export const POSITION_LOST_MINUTES = 10;

/** Whether a position belongs to the shift. Where a driver is at other times is private. */
export const isDuringShift = (
  moment: Date,
  { startedAt, endedAt }: { readonly startedAt: Date; readonly endedAt: Date | null },
): boolean =>
  moment >= startedAt &&
  (endedAt === null || moment <= endedAt) &&
  moment.getTime() <= startedAt.getTime() + MOST_RECORDING_MS;

/** Meters in a second, about 200 miles in an hour. A phone that says more is wrong. */
export const MOST_SPEED = 90;

/** A position that is less exact than this, in meters, says nothing about the speed. */
export const SPEED_ACCURACY = 50;

const PER_HOUR = { MILE: 2.236936, KILOMETER: 3.6 } as const;
export type SpeedUnit = keyof typeof PER_HOUR;

/** Phones measure meters in a second. People read miles or kilometers in an hour. */
export const speedIn = (metersPerSecond: number, unit: SpeedUnit): number =>
  Math.round(metersPerSecond * PER_HOUR[unit]);

/** The slowest speed, in meters in a second, that is rounded to more than the limit. */
export const fasterThan = (limit: number, unit: SpeedUnit): number =>
  (limit + 0.5) / PER_HOUR[unit];

/** The alert stays this long after the last fast position, and a later one is a new alert. */
export const SPEED_ALERT_MINUTES = 30;

interface FastPosition {
  readonly recordedAt: Date;
  readonly speed: number;
}

/**
 * The fast driving that dispatch should know about now. `positions` are only the ones above the
 * limit, the oldest first. Fast positions that follow each other closely are one alert.
 */
export function lastSpeeding(
  positions: readonly FastPosition[],
  now: Date,
): { readonly since: Date; readonly top: number } | null {
  const pause = SPEED_ALERT_MINUTES * 60_000;
  const last = positions.at(-1);
  if (last === undefined || now.getTime() - last.recordedAt.getTime() > pause) {
    return null;
  }
  let since = last.recordedAt;
  let top = last.speed;
  for (const { recordedAt, speed } of positions.toReversed()) {
    if (since.getTime() - recordedAt.getTime() > pause) break;
    since = recordedAt;
    top = Math.max(top, speed);
  }
  return { since, top };
}
