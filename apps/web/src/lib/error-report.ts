import type { ErrorReport } from '@armoosa/contracts';
import { ApiError } from './api-client';
import { BROWSER_API_PATH } from './api-url';

const PLACES = 8;
/** An error can repeat with every drawing of the page. */
const MOST_REPORTS = 5;

/** Chrome writes `at save (https://…/a.js:1:2)`, Firefox and Safari write `save@https://…/a.js:1:2`. */
const LINE = /^(.*?)(https?:\/\/[^\s()]+):(\d+):(\d+)\)?$/;
const nameOf = (before: string) => before.replace(/^\s*at |\basync |[^\w$.<> ]/g, '').trim();

/**
 * Says only where an error happened. Its text stays in the browser: it can repeat what a person has
 * typed or opened. `null` when no code of this website took part, for example in an extension.
 */
export function describeError(
  error: unknown,
  { origin, pathname }: Pick<Location, 'origin' | 'pathname'>,
): ErrorReport | null {
  if (!(error instanceof Error)) {
    return null;
  }
  const place = (error.stack ?? '').split('\n').flatMap((line) => {
    const [, before = '', address = '', row, column] = LINE.exec(line) ?? [];
    if (!address.startsWith(`${origin}/`)) {
      return [];
    }
    const spot = `(${new URL(address).pathname}:${row}:${column})`;
    return [['at', nameOf(before), spot].filter((part) => part !== '').join(' ')];
  });
  if (place.length === 0) {
    return null;
  }
  return {
    type: /^[\w$.]{1,60}$/.test(error.name) ? error.name : 'Error',
    code: error instanceof ApiError ? error.code : null,
    place: place.filter((line) => line.length <= 300).slice(0, PLACES),
    page: pathname.replace(/[^\w\-./:%]/g, '').slice(0, 300),
  };
}

const reported = new Set<string>();

/** Tells the server that something on the page broke. Never throws. */
export function reportError(error: unknown): void {
  // The server knows about its own errors, and nobody can report a missing connection.
  if (error instanceof ApiError && error.code !== 'unexpected_answer') {
    return;
  }
  const report = describeError(error, window.location);
  const key = `${report?.type}|${report?.place[0]}`;
  if (report === null || reported.has(key) || reported.size >= MOST_REPORTS) {
    return;
  }
  reported.add(key);
  void fetch(`${BROWSER_API_PATH}/error-reports`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(report),
    // The person may leave the broken page at once.
    keepalive: true,
  }).catch(() => undefined);
}
