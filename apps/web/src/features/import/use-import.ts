import type { ImportResult } from '@armoosa/contracts';
import { useMutation } from '@tanstack/react-query';
import { useRefresh } from '@/features/records/queries';
import type { ImportRow } from './values';

export interface Checked<Result extends ImportResult = ImportResult> {
  readonly rows: readonly ImportRow[];
  readonly result: Result;
}

function goodRows(checked: Checked | undefined): readonly ImportRow[] {
  const bad = new Set(checked?.result.problems.map(({ row }) => row));
  return checked?.rows.filter((_, row) => !bad.has(row)) ?? [];
}

/** First the API only checks all rows. Then it saves the good ones together. */
export function useImport<Result extends ImportResult>(
  rows: readonly ImportRow[],
  send: (rows: readonly ImportRow[], save: boolean) => Promise<Result>,
  onSaved?: () => void,
) {
  const refresh = useRefresh();
  const check = useMutation({
    mutationFn: async (): Promise<Checked<Result>> => ({ rows, result: await send(rows, false) }),
  });
  const good = goodRows(check.data);
  const save = useMutation({
    mutationFn: () => send(good, true),
    onSuccess: async (result) => {
      await refresh();
      if (result.saved === 0) {
        // Something has changed since the check, so the person sees the new problems first.
        check.mutate();
      } else {
        onSaved?.();
      }
    },
  });
  return { check, save, good, isSaved: (save.data?.saved ?? 0) > 0 };
}
export type ImportFlow = ReturnType<typeof useImport<ImportResult>>;
