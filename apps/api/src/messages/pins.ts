import { MOST_PINS, type Pin } from '@armoosa/contracts';
import { conflict } from '../common/app-error.js';

interface PinnedRow {
  readonly id: string;
  readonly authorName: string;
  readonly createdAt: Date;
  readonly pinnedByName: string | null;
}

export const toPin = (row: PinnedRow, text: string): Pin => ({
  id: row.id,
  authorName: row.authorName,
  text,
  sentAt: row.createdAt.toISOString(),
  pinnedByName: row.pinnedByName ?? '',
});

const LONGEST_BEGINNING = 80;

/** Enough to recognize the message in the line "Dana pinned …". */
export function beginningOf(text: string): string {
  const line = text.replace(/\s+/g, ' ');
  const letters = [...line];
  return letters.length <= LONGEST_BEGINNING
    ? line
    : `${letters.slice(0, LONGEST_BEGINNING).join('').trimEnd()}…`;
}

export function checkPins(count: number): void {
  if (count >= MOST_PINS) {
    throw conflict('too_many_pins', 'This conversation has too many pinned messages');
  }
}
