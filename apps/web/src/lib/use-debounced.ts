import { useEffect, useState } from 'react';

const PAUSE_MS = 300;

/**
 * The value after typing stops for a moment.
 * Every search of members is written to the history, so it must not run on every letter.
 */
export function useDebounced(value: string): string {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), PAUSE_MS);
    return () => clearTimeout(timer);
  }, [value]);
  return settled;
}
