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
