import { useSyncExternalStore } from 'react';

const ON_KEY = 'alert-sound';
const PLAYED_KEY = 'alert-sound-played';
/** More than can ever be open at once in a normal company. */
const MOST_REMEMBERED = 200;

/** Storage can be blocked. Then the choice lasts until the page is closed. */
const memory = new Map<string, string>();
function read(key: string): string | null {
  try {
    return localStorage.getItem(key) ?? memory.get(key) ?? null;
  } catch {
    return memory.get(key) ?? null;
  }
}
function write(key: string, value: string): void {
  memory.set(key, value);
  try {
    localStorage.setItem(key, value);
  } catch {
    // See above.
  }
}

const listeners = new Set<() => void>();
function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  // Another tab has changed it.
  window.addEventListener('storage', listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', listener);
  };
}

/** Off until a person turns it on, for each browser on its own. */
export const useAlertSound = (): boolean =>
  useSyncExternalStore(
    subscribe,
    () => read(ON_KEY) === 'on',
    () => false,
  );

/** Turning it on also plays it once, so the person hears it and the browser allows it. */
export function setAlertSound(on: boolean): void {
  write(ON_KEY, on ? 'on' : 'off');
  listeners.forEach((listener) => listener());
  if (on) {
    void playSound();
  }
}

/** Before the first click the browser would keep a sound and play it much later. */
const maySound = () => navigator.userActivation.hasBeenActive;

/** Every open tab finds the same alert. Only the first one that may play does it. */
export function soundFor(keys: readonly string[]): void {
  if (!maySound()) {
    return;
  }
  const played = (read(PLAYED_KEY) ?? '').split('\n');
  const fresh = keys.filter((key) => !played.includes(key));
  if (fresh.length > 0) {
    write(PLAYED_KEY, [...played, ...fresh].slice(-MOST_REMEMBERED).join('\n'));
    void playSound();
  }
}

/** Two short notes, the second one higher: frequency and start in seconds. */
const NOTES = [
  [660, 0],
  [880, 0.18],
] as const;
const NOTE_SECONDS = 0.35;
const VOLUME = 0.25;

let context: AudioContext | undefined;

async function playSound(): Promise<void> {
  context ??= new AudioContext();
  await context.resume();
  const now = context.currentTime;
  for (const [frequency, start] of NOTES) {
    const note = context.createOscillator();
    const volume = context.createGain();
    note.frequency.value = frequency;
    // Fades out, because a sudden end is heard as a click.
    volume.gain.setValueAtTime(VOLUME, now + start);
    volume.gain.exponentialRampToValueAtTime(0.001, now + start + NOTE_SECONDS);
    note.connect(volume).connect(context.destination);
    note.start(now + start);
    note.stop(now + start + NOTE_SECONDS);
  }
}
