import type { BoardRun } from '@armoosa/contracts';
import type { Transaction } from '@armoosa/database';

interface PositionRow {
  readonly shiftId: string;
  readonly recordedAt: Date;
  readonly latitude: number;
  readonly longitude: number;
  readonly accuracy: number;
}

/** By shift. A shift has hundreds of positions, so the database reads only the newest of each. */
export async function lastPositions(
  tx: Transaction,
  companyId: string,
  shiftIds: readonly string[],
): Promise<ReadonlyMap<string, PositionRow>> {
  if (shiftIds.length === 0) {
    return new Map();
  }
  const rows = await tx.$queryRaw<PositionRow[]>`
    SELECT s.id AS "shiftId", p.recorded_at AS "recordedAt", p.latitude, p.longitude, p.accuracy
    FROM "driver_shift" s
    CROSS JOIN LATERAL (
      SELECT * FROM "driver_position"
      WHERE company_id = s.company_id AND shift_id = s.id
      ORDER BY recorded_at DESC
      LIMIT 1
    ) p
    WHERE s.company_id = ${companyId}::uuid AND s.id = ANY(${[...shiftIds]}::uuid[])`;
  return new Map(rows.map((row) => [row.shiftId, row]));
}

export const minutesSince = (moment: Date, now: number): number =>
  Math.max(Math.floor((now - moment.getTime()) / 60_000), 0);

export function toPosition(
  row: PositionRow | undefined,
  now: number,
): NonNullable<BoardRun['shift']>['position'] {
  if (row === undefined) {
    return null;
  }
  const { latitude, longitude, accuracy, recordedAt } = row;
  return { latitude, longitude, accuracy, minutesAgo: minutesSince(recordedAt, now) };
}
