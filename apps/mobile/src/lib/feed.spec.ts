import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SignedOutError, UnreachableError } from './api-errors';
import { watchFeed } from './feed';

const ALIVE = 'event: alive\nid: 1\ndata: -\n\n';
const CHANGE = 'event: change\nid: 2\ndata: -\n\n';

/** A server that sends what the test tells it to. */
function server() {
  const feeds: { say: (text: string) => void; end: () => void; signal: AbortSignal }[] = [];
  const open = vi.fn((signal: AbortSignal) => {
    const content = new ReadableStream<Uint8Array>({
      start: (controller) => {
        signal.addEventListener('abort', () => controller.error(new Error('aborted')));
        feeds.push({
          signal,
          say: (text) => controller.enqueue(new TextEncoder().encode(text)),
          end: () => controller.close(),
        });
      },
    });
    return Promise.resolve(content);
  });
  return { open, feeds };
}

describe('feed of changes', () => {
  const onChange = vi.fn();
  const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);
  let stop: () => void = () => undefined;

  beforeEach(() => {
    vi.useFakeTimers();
    onChange.mockReset();
  });
  afterEach(() => {
    stop();
    vi.useRealTimers();
  });

  it('reports changes, also when an event arrives in pieces', async () => {
    const { open, feeds } = server();
    stop = watchFeed(open, onChange);
    await wait(0);
    feeds[0]?.say(ALIVE);
    await wait(5_000);
    expect(onChange).not.toHaveBeenCalled();

    feeds[0]?.say(CHANGE.slice(0, 9));
    await wait(1_000);
    expect(onChange).not.toHaveBeenCalled();
    feeds[0]?.say(CHANGE.slice(9) + ALIVE);
    await wait(200);
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('joins many changes into few calls', async () => {
    const { open, feeds } = server();
    stop = watchFeed(open, onChange);
    await wait(0);
    for (let number = 0; number < 20; number += 1) {
      feeds[0]?.say(CHANGE);
      await wait(100);
    }
    await wait(3_000);
    expect(onChange).toHaveBeenCalledTimes(2);
  });

  it('connects again after the end, an error and a silence, and asks for what it missed', async () => {
    const { open, feeds } = server();
    open.mockRejectedValueOnce(new UnreachableError());
    stop = watchFeed(open, onChange);
    await wait(5_000);
    expect(feeds).toHaveLength(1);
    expect(onChange).not.toHaveBeenCalled();

    feeds[0]?.end();
    await wait(5_200);
    expect(feeds).toHaveLength(2);
    expect(onChange).toHaveBeenCalledTimes(1);

    feeds[1]?.say(ALIVE);
    await wait(49_000);
    expect(feeds[1]?.signal.aborted).toBe(false);
    await wait(6_200);
    expect(feeds[1]?.signal.aborted).toBe(true);
    expect(feeds).toHaveLength(3);
  });

  it('ends with the login, and when nobody watches any more', async () => {
    const { open, feeds } = server();
    stop = watchFeed(open, onChange);
    await wait(0);
    feeds[0]?.say(CHANGE);
    await wait(0);
    stop();
    expect(feeds[0]?.signal.aborted).toBe(true);
    await wait(60_000);
    expect(onChange).not.toHaveBeenCalled();
    expect(open).toHaveBeenCalledTimes(1);

    open.mockRejectedValueOnce(new SignedOutError());
    stop = watchFeed(open, onChange);
    await wait(60_000);
    expect(open).toHaveBeenCalledTimes(2);
  });
});
