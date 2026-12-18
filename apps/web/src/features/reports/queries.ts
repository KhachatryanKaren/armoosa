import {
  adjustableSchema,
  reportSchema,
  runNamesSchema,
  type Report,
  type ReportQuery,
} from '@armoosa/contracts';
import type { AdjustableReport, ReportName } from '@armoosa/domain';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCompany } from '@/features/auth/session';
import { api } from '@/lib/api-client';
import type { ReportFilterValues } from './report-filters';

export type ReportChoice = Pick<ReportQuery, 'from' | 'to' | 'groupBy'> & ReportFilterValues;

const addressOf = (url: string, choice: ReportChoice, all: boolean) =>
  `${url}?${new URLSearchParams({ ...choice, all: String(all) }).toString()}`;

/** `undefined` while the period is not correct. */
export function useReport(name: ReportName, choice: ReportChoice | undefined) {
  const url = useCompany().path(`reports/${name}`);
  return useQuery({
    queryKey: [url, choice],
    enabled: choice !== undefined,
    queryFn: () => api.get(addressOf(url, choice as ReportChoice, false), reportSchema),
    placeholderData: keepPreviousData,
    // Every opening is written to the change history.
    refetchOnWindowFocus: false,
  });
}

/** `undefined` while nobody needs them. */
export function useRunNames(range: Pick<ReportQuery, 'from' | 'to'> | undefined) {
  const url = useCompany().path('reports/run-names');
  return useQuery({
    queryKey: [url, range?.from, range?.to],
    enabled: range !== undefined,
    queryFn: () =>
      api.get(
        `${url}?${new URLSearchParams({ from: range?.from ?? '', to: range?.to ?? '' }).toString()}`,
        runNamesSchema,
      ),
    placeholderData: keepPreviousData,
  });
}

/** Loads every row and gives them to `save`. An error while saving is shown like any other. */
export function useReportExport(
  name: ReportName,
  save: (report: Report, choice: ReportChoice) => Promise<void>,
) {
  const url = useCompany().path(`reports/${name}`);
  return useMutation({
    mutationFn: async (choice: ReportChoice) =>
      save(await api.get(addressOf(url, choice, true), reportSchema), choice),
  });
}

export function useAdjustable(report: AdjustableReport, targetId: string) {
  const url = useCompany().path(`reports/adjustable/${report}/${targetId}`);
  return useQuery({
    queryKey: [url],
    queryFn: () => api.get(url, adjustableSchema),
    staleTime: 0,
  });
}

/** Adds an adjustment, or takes one back with `/:id/reverse`. */
export function useAdjustmentStep() {
  const { path } = useCompany();
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ rest = '', body }: { rest?: string; body: object }) =>
      api.send('POST', path(`reports/adjustments${rest}`), body),
    onSettled: () =>
      client.invalidateQueries({
        predicate: ({ queryKey: [key] }) =>
          typeof key === 'string' && key.startsWith(path('reports')),
      }),
  });
}
