import type { ImportKind, ImportResult } from '@armoosa/contracts';
import { fieldsOf } from '@/features/records/forms';
import type { ImportRow } from './values';

/** The same problem with the same value, in one or many rows. */
export interface ProblemGroup {
  readonly field: string;
  readonly code: string;
  /** As it is written in the file. */
  readonly value: string;
  /** Row numbers as Excel shows them. */
  readonly rows: readonly number[];
}

/** One unknown payer in 300 rows is one problem to solve, not 300. The largest comes first. */
export function groupProblems(
  kind: ImportKind,
  { rows, result }: { readonly rows: readonly ImportRow[]; readonly result: ImportResult },
  valueOf: (index: number, field: string) => string,
): ProblemGroup[] {
  const groups = new Map<string, Omit<ProblemGroup, 'rows'> & { rows: number[] }>();
  const order = fieldsOf(kind).map(({ name }) => name);
  for (const { row, fields } of result.problems) {
    const index = rows[row]?.index ?? 0;
    for (const [field, problem] of Object.entries(fields)) {
      // A file that was imported before would otherwise list every record on its own.
      const value = problem === 'already_saved' ? '' : valueOf(index, field);
      // "Enter a value" would be wrong next to a value.
      const code = problem === 'invalid_type' && value !== '' ? 'invalid' : problem;
      const key = JSON.stringify([field, code, value]);
      const group = groups.get(key) ?? { field, code, value, rows: [] };
      group.rows.push(index + 1);
      groups.set(key, group);
    }
  }
  return [...groups.values()].sort(
    (a, b) => b.rows.length - a.rows.length || order.indexOf(a.field) - order.indexOf(b.field),
  );
}
