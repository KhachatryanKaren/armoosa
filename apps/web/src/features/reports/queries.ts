import { reportSchema, type Report, type ReportQuery } from '@armoosa/contracts';
import type { ReportName } from '@armoosa/domain';
import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query';
import { useCompany } from '@/features/auth/session';
import { api } from '@/lib/api-client';

export type ReportChoice = Pick<ReportQuery, 'from' | 'to' | 'groupBy'>;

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
