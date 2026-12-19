const DAY_MS = 24 * 60 * 60_000;

interface DailyTimes {
  /** After a start, the first requests of people are more important. */
  readonly firstAfterMs: number;
  /** How long after midnight (UTC) the work begins. */
  readonly afterMidnightMs: number;
}

/** Repeats the work every day while the server runs. The work itself must never throw. */
export function startDaily(
  work: () => Promise<void>,
  { firstAfterMs, afterMidnightMs }: DailyTimes,
): void {
  const runAfter = (delay: number) =>
    // Must not keep a stopping server alive.
    setTimeout(() => {
      void work().finally(() => {
        runAfter(DAY_MS - (Date.now() % DAY_MS) + afterMidnightMs);
      });
    }, delay).unref();
  runAfter(firstAfterMs);
}
