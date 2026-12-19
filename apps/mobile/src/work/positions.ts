import { locationSchema } from '@armoosa/contracts';
import { MOST_POSITIONS, MOST_SECONDS_AGO, MOST_SPEED, SPEED_ACCURACY } from '@armoosa/domain';
import { z } from 'zod';

const EVERY_MS = 30_000;
const STANDING_MS = 5 * 60_000;
/** A standing phone seems to jump around by some meters. */
const MOVED_METERS = 50;
/** More than a day of driving without internet. */
const MOST_WAITING = 3000;
const EARTH_METERS = 6_371_000;

export const positionSchema = locationSchema.extend({
  id: z.uuid(),
  runId: z.uuid(),
  /** Milliseconds on the clock of the phone. */
  at: z.number(),
  /** The highest since the saved position before, in meters in a second. */
  speed: z.number().min(0).max(MOST_SPEED).nullable().default(null),
});
export type Position = z.infer<typeof positionSchema>;

/** Good enough for the short way between two positions. */
export function metersBetween(
  from: Pick<Position, 'latitude' | 'longitude'>,
  to: Pick<Position, 'latitude' | 'longitude'>,
): number {
  const radians = (degrees: number) => (degrees * Math.PI) / 180;
  const north = radians(to.latitude - from.latitude);
  const east =
    radians(to.longitude - from.longitude) * Math.cos(radians((from.latitude + to.latitude) / 2));
  return Math.hypot(north, east) * EARTH_METERS;
}

/** What a phone says about its speed, if it can be believed. */
export const speedOf = ({
  speed,
  accuracy,
}: {
  readonly speed: number | null;
  readonly accuracy: number;
}): number | null =>
  speed !== null && speed >= 0 && speed <= MOST_SPEED && accuracy <= SPEED_ACCURACY ? speed : null;

export const fastest = (one: number | null, other: number | null): number | null =>
  one === null || other === null ? (one ?? other) : Math.max(one, other);

/** Phones report up to once a second. This is enough for the way and saves internet. */
export function isWorthSaving(last: Position | null, next: Position): boolean {
  if (last === null || last.runId !== next.runId) {
    return true;
  }
  const passed = next.at - last.at;
  return passed >= STANDING_MS || (passed >= EVERY_MS && metersBetween(last, next) >= MOVED_METERS);
}

/** Keeps the whole way with fewer points when there are too many, instead of losing its start. */
export const thinOut = (waiting: readonly Position[]): readonly Position[] =>
  waiting.length > MOST_WAITING ? waiting.filter((_, index) => index % 2 === 0) : waiting;

const secondsAgo = ({ at }: Position, now: number) => Math.max(Math.round((now - at) / 1000), 0);

/** The server takes nothing older. */
export const isTooOld = (position: Position, now: number): boolean =>
  secondsAgo(position, now) > MOST_SECONDS_AGO;

/** The next positions of one run, and their request. The age is measured when it is sent. */
export function nextBatch(
  waiting: readonly Position[],
  runId: string,
  now: number,
): { ids: ReadonlySet<string>; path: string; body: object } {
  const batch = waiting.filter((position) => position.runId === runId).slice(0, MOST_POSITIONS);
  return {
    ids: new Set(batch.map(({ id }) => id)),
    path: `driver/runs/${runId}/positions`,
    body: {
      positions: batch.map((position) => ({
        id: position.id,
        latitude: position.latitude,
        longitude: position.longitude,
        accuracy: position.accuracy,
        speed: position.speed,
        secondsAgo: secondsAgo(position, now),
      })),
    },
  };
}
