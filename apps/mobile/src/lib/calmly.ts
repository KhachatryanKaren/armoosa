/** A busy company changes often. Everybody who watches still asks at most this often. */
const SHORTEST_PAUSE_MS = 2_000;
/** Changes that belong together arrive together. */
const COLLECT_MS = 150;

/** Joins many changes into few calls. */
export function calmly(action: () => void): { run: () => void; stop: () => void } {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let last = 0;
  return {
    run: () => {
      timer ??= setTimeout(
        () => {
          timer = undefined;
          last = Date.now();
          action();
        },
        Math.max(COLLECT_MS, last + SHORTEST_PAUSE_MS - Date.now()),
      );
    },
    stop: () => clearTimeout(timer),
  };
}
