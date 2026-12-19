import { z } from 'zod';
import { readStored, writeStored } from '@/lib/browser-storage';
import { NAME_PARTS, isFullName } from './names';
import { plain, type Matches, type TableHead } from './columns';

/**
 * What the columns and words of one payer mean, so a daily list is matched only once. It stays in
 * this browser and has no data of passengers.
 */
const memorySchema = z.object({
  /** Our field for every title. Empty: the column is left out. */
  columns: z.record(z.string(), z.string()),
  /** Our service for every word. */
  services: z.record(z.string(), z.string()),
  minutesBefore: z.int().nullable(),
});
export type ListMemory = z.infer<typeof memorySchema>;

const NOTHING: ListMemory = { columns: {}, services: {}, minutesBefore: null };
const keyOf = (payerId: string) => `trip-list:${payerId}`;

export function readMemory(payerId: string): ListMemory {
  try {
    const saved = memorySchema.safeParse(JSON.parse(readStored(keyOf(payerId)) ?? 'null'));
    return saved.success ? saved.data : NOTHING;
  } catch {
    return NOTHING;
  }
}

export function saveMemory(payerId: string, memory: ListMemory): void {
  const columns = Object.fromEntries(
    Object.entries(memory.columns).map(([title, field]) => [plain(title), field]),
  );
  writeStored(keyOf(payerId), JSON.stringify({ ...memory, columns }));
}

/** The choice of last time wins over a guess. Every field is still used only once. */
export function withMemory(guessed: Matches, { columns }: TableHead, memory: ListMemory): Matches {
  const known = columns.flatMap(({ index, title }) => {
    const field = memory.columns[plain(title)];
    return field === undefined ? [] : [{ index, field }];
  });
  if (known.length === 0) {
    return guessed;
  }
  const used = new Set(known.map(({ field }) => field));
  const hasFullName = [...used].some(isFullName);
  const others = Object.entries(guessed).filter(
    ([key, field]) =>
      !known.some(({ index }) => index === Number(key)) &&
      !used.has(field) &&
      !(hasFullName && NAME_PARTS.includes(field)),
  );
  const chosen = known.filter(({ field }) => field !== '');
  return {
    ...Object.fromEntries(others),
    ...Object.fromEntries(chosen.map(({ index, field }): [number, string] => [index, field])),
  };
}
