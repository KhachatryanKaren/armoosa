import type { ImportResult } from '@armoosa/contracts';
import { FULL_NAME } from './names';
import type { ImportShape } from './shape';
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
  { fields }: ImportShape,
  {
    rows,
    result,
  }: { readonly rows: readonly ImportRow[]; readonly result: Pick<ImportResult, 'problems'> },
  valueOf: (index: number, field: string) => string,
): ProblemGroup[] {
  const groups = new Map<string, Omit<ProblemGroup, 'rows'> & { rows: number[] }>();
  const order = fields.map(({ name }) => name);
  const add = (problem: Omit<ProblemGroup, 'rows'>, index: number) => {
    const key = JSON.stringify([problem.field, problem.code, problem.value]);
    const group = groups.get(key) ?? { ...problem, rows: [] };
    group.rows.push(index + 1);
    groups.set(key, group);
  };
  for (const { row, fields: wrong } of result.problems) {
    const index = rows[row]?.index ?? 0;
    const name = rows[row]?.name;
    for (const [field, problem] of Object.entries(wrong)) {
      if (name !== undefined && problem === 'missing' && field in name) {
        add({ field: FULL_NAME, code: 'half_name', value: name.text }, index);
        continue;
      }
      // A file that was imported before would otherwise list every record on its own.
      const value = problem === 'already_saved' ? '' : valueOf(index, field);
      // "Enter a value" would be wrong next to a value.
      const code = problem === 'invalid_type' && value !== '' ? 'invalid' : problem;
      add({ field, code, value }, index);
    }
  }
  return [...groups.values()].sort(
    (a, b) => b.rows.length - a.rows.length || order.indexOf(a.field) - order.indexOf(b.field),
  );
}
