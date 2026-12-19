import { SignedOutError } from './api-errors';
import { calmly } from './calmly';

const RETRY_MS = 5_000;
/** The server says something every 20 seconds. After a longer silence the connection is dead. */
const SILENCE_MS = 50_000;

type Content = ReadableStream<Uint8Array>;

/** Calls `onChange` for each `change` event, until the server ends the feed. */
async function listen(content: Content, onChange: () => void, onSilence: () => void) {
  const reader = content.getReader();
  const decoder = new TextDecoder();
  let text = '';
  for (;;) {
    const silence = setTimeout(onSilence, SILENCE_MS);
    const { done, value } = await reader.read().finally(() => clearTimeout(silence));
    if (done) {
      return;
    }
    // An event ends with an empty line, and can arrive in pieces.
    const events = (text + decoder.decode(value, { stream: true })).split('\n\n');
    text = events.pop() ?? '';
    if (events.some((event) => event.split('\n').includes('event: change'))) {
      onChange();
    }
  }
}

/**
 * Keeps the feed of changes open and calls `onChange`. Phones have no `EventSource`, so this
 * does the same with a normal request. Without the feed the app still asks regularly.
 */
export function watchFeed(
  open: (signal: AbortSignal) => Promise<Content>,
  onChange: () => void,
): () => void {
  const calm = calmly(onChange);
  let closing = new AbortController();
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let wasOpen = false;

  const connect = async () => {
    const current = new AbortController();
    closing = current;
    try {
      const content = await open(current.signal);
      // Something may have changed while the connection was broken.
      if (wasOpen) {
        calm.run();
      }
      wasOpen = true;
      await listen(content, calm.run, () => current.abort());
    } catch (error) {
      // The next normal request shows the login page.
      if (error instanceof SignedOutError) {
        return;
      }
    }
    if (!stopped) {
      timer = setTimeout(() => void connect(), RETRY_MS);
    }
  };
  void connect();

  return () => {
    stopped = true;
    clearTimeout(timer);
    calm.stop();
    closing.abort();
  };
}
