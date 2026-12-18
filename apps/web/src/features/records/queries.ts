import {
  openedRecordSchema,
  recordOptionsSchema,
  recordPageSchema,
  recordSchema,
  type OpenedRecord,
  type RecordKind,
  type RecordPeriod,
} from '@armoosa/contracts';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCompany } from '@/features/auth/session';
import { api } from '@/lib/api-client';

export interface ListFilter {
  readonly search: string;
  readonly status: string;
  readonly showsRetired: boolean;
  readonly page: number;
  readonly period: RecordPeriod;
  /** Only runs of this schedule, or `NONE` for runs without one. */
  readonly runScheduleId?: string;
}

export function recordQuery(filter: ListFilter): string {
  const { search, status, showsRetired, page, period, runScheduleId } = filter;
  const params = new URLSearchParams({
    page: String(page),
    period,
    retired: showsRetired ? 'SHOW' : 'HIDE',
  });
  if (search !== '') {
    params.set('search', search);
  }
  if (status !== '') {
    params.set('status', status);
  }
  if (runScheduleId !== undefined) {
    params.set('runScheduleId', runScheduleId);
  }
  return params.toString();
}

export function useRecords(kind: RecordKind, filter: ListFilter) {
  const { path } = useCompany();
  const url = path(`records/${kind}`);
  return useQuery({
    queryKey: [url, 'list', filter],
    queryFn: () => api.get(`${url}?${recordQuery(filter)}`, recordPageSchema),
    placeholderData: keepPreviousData,
  });
}

export function useRecord(kind: RecordKind, id: string | null) {
  const { path } = useCompany();
  const url = path(`records/${kind}`);
  return useQuery({
    queryKey: [url, 'one', id],
    enabled: id !== null,
    queryFn: () => api.get(`${url}/${id}`, openedRecordSchema),
    // A form must never start from old values.
    staleTime: 0,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
}

interface OptionFilter {
  readonly memberId?: string | undefined;
  /** Also what is no longer used, to look back. */
  readonly withRetired?: boolean;
}

export function useRecordOptions(
  kind: RecordKind,
  search: string,
  enabled: boolean,
  { memberId, withRetired = false }: OptionFilter = {},
) {
  const { path } = useCompany();
  const url = path(`records/${kind}`);
  return useQuery({
    queryKey: [url, 'options', search, memberId, withRetired],
    enabled,
    queryFn: () =>
      api.get(
        `${url}/options?${new URLSearchParams({ search, ...(memberId && { memberId }), ...(withRetired && { withRetired: 'true' }) }).toString()}`,
        recordOptionsSchema,
      ),
    placeholderData: keepPreviousData,
  });
}

/** Refreshes every list of the company, because other kinds can show the changed name. */
export function useRefresh() {
  const client = useQueryClient();
  return () => client.invalidateQueries({ predicate: ({ queryKey }) => queryKey[1] !== 'one' });
}

export function useSaveRecord(kind: RecordKind, opened: OpenedRecord | null) {
  const { path } = useCompany();
  const refresh = useRefresh();
  const url = path(`records/${kind}`);
  return useMutation({
    mutationFn: (input: Record<string, unknown>) =>
      opened === null
        ? api.submit('POST', url, input, recordSchema)
        : api.submit(
            'PUT',
            `${url}/${opened.item.id}?${new URLSearchParams({ version: opened.version }).toString()}`,
            input,
            recordSchema,
          ),
    onSuccess: refresh,
  });
}

export function useDeleteRecord(kind: RecordKind, id: string | null) {
  const { path } = useCompany();
  const refresh = useRefresh();
  return useMutation({
    mutationFn: () => api.send('DELETE', path(`records/${kind}/${id}`)),
    onSuccess: refresh,
  });
}
