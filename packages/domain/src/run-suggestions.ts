import { addMinutes } from './time.js';
import { rideEnd, runWarnings, type PlannedTrip, type RunFacts } from './trips.js';

/** A trip with the facts that say whether one vehicle can do it between its other trips. */
export interface Ride extends PlannedTrip {
  readonly id: string;
  readonly serviceDate: string;
  readonly memberId: string;
  readonly from: string;
  readonly to: string;
}

export interface RunWithRides {
  readonly id: string;
  readonly facts: RunFacts;
  readonly rides: readonly Ride[];
}

/**
 * Why a run was chosen, the strongest reason first:
 * - `shared`: it already takes somebody between the same places at the same time
 * - `same_passenger`: the passenger already rides on it on this day
 * - `near`: the place before or after is in the same ZIP code
 * - `free`: it has time, and nothing better was found
 */
export type SuggestionReason = 'shared' | 'same_passenger' | 'near' | 'free';

export interface RunSuggestion {
  readonly runId: string;
  readonly reason: SuggestionReason;
}

/** Passengers between the same places ride together when they start within this time. */
const SHARED_MINUTES = 30;

/** From 0, unknown or far, to 3, the same place. ZIP codes stand in until there is a map. */
type Closeness = 0 | 1 | 2 | 3;
const SAME_ZIP = 2;
/** Time to drive empty to the next passenger, for each closeness. Guessed on purpose, not exact. */
const GAP_MINUTES: Readonly<Record<Closeness, number>> = { 0: 45, 1: 20, 2: 10, 3: 0 };

/** The ZIP code at the end of an address. A house number never counts as one. */
const zipOf = (address: string) => /\D(\d{5})(?:-\d{4})?(?:,? USA?)?\s*$/i.exec(address)?.[1];

function closeness(one: string, other: string): Closeness {
  const plain = (address: string) =>
    address
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  if (plain(one) === plain(other)) return 3;
  const zip = zipOf(one);
  const otherZip = zipOf(other);
  if (zip === undefined || otherZip === undefined) return 0;
  if (zip === otherZip) return SAME_ZIP;
  // The first three digits name one area of the post office.
  return zip.slice(0, 3) === otherZip.slice(0, 3) ? 1 : 0;
}

const isShared = (one: Ride, other: Ride): boolean =>
  Math.abs(one.pickupAt.getTime() - other.pickupAt.getTime()) <= SHARED_MINUTES * 60_000 &&
  closeness(one.from, other.from) === 3 &&
  closeness(one.to, other.to) === 3;

const follows = (first: Ride, second: Ride): boolean =>
  addMinutes(rideEnd(first), GAP_MINUTES[closeness(first.to, second.from)]) <= second.pickupAt;

/** How well the ride fits between the others, or `null` when one vehicle cannot do all of them. */
function fitOf(ride: Ride, { facts, rides }: RunWithRides) {
  if (
    facts.serviceDate !== ride.serviceDate ||
    (facts.status !== 'PLANNED' && facts.status !== 'ACTIVE') ||
    rideEnd(ride) > facts.endsAt ||
    facts.breaks.some(
      ({ startsAt, endsAt }) => ride.pickupAt < endsAt && rideEnd(ride) > startsAt,
    ) ||
    runWarnings(facts, [...rides, ride]).length > 0
  ) {
    return null;
  }
  const others = rides.filter((other) => !isShared(ride, other));
  const before = others.filter((other) => follows(other, ride));
  const after = others.filter((other) => follows(ride, other));
  if (others.some((other) => !before.includes(other) && !after.includes(other))) {
    return null;
  }
  const last = before.reduce<Ride | undefined>(
    (best, other) => (best === undefined || rideEnd(other) >= rideEnd(best) ? other : best),
    undefined,
  );
  const next = after.reduce<Ride | undefined>(
    (best, other) => (best === undefined || other.pickupAt < best.pickupAt ? other : best),
    undefined,
  );
  const near = [
    last === undefined ? 0 : closeness(last.to, ride.from),
    next === undefined ? 0 : closeness(ride.to, next.from),
  ];
  const shared = others.length < rides.length;
  const samePassenger = rides.some(({ memberId }) => memberId === ride.memberId);
  const reason: SuggestionReason = shared
    ? 'shared'
    : samePassenger
      ? 'same_passenger'
      : Math.max(...near) >= SAME_ZIP
        ? 'near'
        : 'free';
  return {
    reason,
    score:
      (shared ? 20 : 0) +
      (samePassenger ? 10 : 0) +
      near.reduce<number>((sum, one) => sum + one, 0),
  };
}

/**
 * Suggests a run for each ride, in the order of the pickups. Only runs that get no warning from
 * it are suggested. Of equal runs the one with fewer trips wins. Without a map it cannot know the
 * real driving times, so a person has to check the result.
 */
export function suggestRuns(
  rides: readonly Ride[],
  runs: readonly RunWithRides[],
): ReadonlyMap<string, RunSuggestion> {
  const plan = runs.map(({ id, facts, rides: own }) => ({ id, facts, rides: [...own] }));
  const suggestions = new Map<string, RunSuggestion>();
  const inOrder = rides.toSorted((a, b) => a.pickupAt.getTime() - b.pickupAt.getTime());
  for (const ride of inOrder) {
    const [best] = plan
      .flatMap((run) => {
        const fit = fitOf(ride, run);
        return fit === null ? [] : [{ run, ...fit }];
      })
      .sort((a, b) => b.score - a.score || a.run.rides.length - b.run.rides.length);
    if (best !== undefined) {
      best.run.rides.push(ride);
      suggestions.set(ride.id, { runId: best.run.id, reason: best.reason });
    }
  }
  return suggestions;
}
