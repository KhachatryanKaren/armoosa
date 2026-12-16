const RETRY_MS = 5_000;
/** A busy company changes often. Every open page still asks at most this often. */
const SHORTEST_PAUSE_MS = 2_000;
/** Changes that belong together arrive together. */
const COLLECT_MS = 150;

/**
 * Keeps one connection to the feed and calls `onChange` for each change.
 * `renewAccess` runs before every new try, because the login may have ended meanwhile.
 */
function connect(url: string, onChange: () => void, renewAccess: () => Promise<void>): () => void {
  let source: EventSource | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;
  let wasOpen = false;

  const open = () => {
    if (stopped) {
      return;
    }
    source = new EventSource(url);
    source.addEventListener('open', () => {
      // Something may have changed while the connection was broken.
      if (wasOpen) {
        onChange();
      }
      wasOpen = true;
    });
    source.addEventListener('change', onChange);
    source.addEventListener('error', () => {
      // The browser repeats broken connections by itself, but gives up after a refusal.
      if (source?.readyState === EventSource.CLOSED) {
        timer = setTimeout(() => void renewAccess().finally(open), RETRY_MS);
      }
    });
  };
  open();

  return () => {
    stopped = true;
    clearTimeout(timer);
    source?.close();
  };
}

/** Joins many changes into few calls. */
function calmly(action: () => void): { run: () => void; stop: () => void } {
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

/**
 * A browser opens only six connections to one site, so all tabs share one: the tab that holds the
 * lock is connected and tells the others. When it closes, the next tab takes over.
 */
export function watchFeed(
  url: string,
  onChange: () => void,
  renewAccess: () => Promise<void>,
): () => void {
  const calm = calmly(onChange);
  const closing = new AbortController();
  const tabs = new BroadcastChannel(url);
  tabs.addEventListener('message', calm.run);

  navigator.locks
    .request(url, { signal: closing.signal }, () => {
      // The turn can come in the same moment in which the page closes.
      if (closing.signal.aborted) {
        return;
      }
      const disconnect = connect(
        url,
        () => {
          calm.run();
          tabs.postMessage('change');
        },
        renewAccess,
      );
      return new Promise<void>((resolve) => {
        closing.signal.addEventListener('abort', () => {
          disconnect();
          resolve();
        });
      });
    })
    // Closed while it was still waiting for its turn.
    .catch(() => undefined);

  return () => {
    closing.abort();
    calm.stop();
    tabs.close();
  };
}
