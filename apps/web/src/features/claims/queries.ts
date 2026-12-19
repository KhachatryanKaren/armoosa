import {
  answerFileResultSchema,
  claimBatchPageSchema,
  claimDownloadSchema,
  claimFormsSchema,
  claimPreviewSchema,
  claimSetupSchema,
  openedClaimBatchSchema,
  type ClaimPreviewQuery,
  type ClaimSetupInput,
  type NewClaimBatchInput,
  type VoidClaimsInput,
} from '@armoosa/contracts';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { useCompany } from '@/features/auth/session';
import { api } from '@/lib/api-client';
import { saveFile } from '@/lib/save-file';

export function useClaimSetup() {
  const { path, can } = useCompany();
  const url = path('claims/setup');
  return useQuery({
    queryKey: [url],
    enabled: can('claims:view'),
    queryFn: () => api.get(url, claimSetupSchema),
    refetchOnWindowFocus: false,
  });
}

export function useSaveClaimSetup() {
  const url = useCompany().path('claims/setup');
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: ClaimSetupInput) => api.submit('PUT', url, input, claimSetupSchema),
    onSuccess: (saved) => {
      client.setQueryData([url], saved);
    },
  });
}

export function useClaimBatches(state: string, page: number) {
  const { path, can } = useCompany();
  const url = path('claims/batches');
  return useQuery({
    queryKey: [url, state, page],
    enabled: can('claims:view'),
    queryFn: () => api.get(`${url}?state=${state}&page=${page}`, claimBatchPageSchema),
    placeholderData: keepPreviousData,
  });
}

export function useOpenedClaimBatch(id: string) {
  const { path, can } = useCompany();
  const url = path(`claims/batches/${id}`);
  return useQuery({
    queryKey: [url],
    enabled: can('claims:view'),
    queryFn: () => api.get(url, openedClaimBatchSchema),
    staleTime: 0,
    refetchOnWindowFocus: false,
  });
}

/** Every reading of the forms is in the change history, so it does not happen without a reason. */
export function useClaimForms(id: string, page: number) {
  const { path, can } = useCompany();
  const url = path(`claims/batches/${id}/forms`);
  return useQuery({
    queryKey: [url, page],
    enabled: can('claims:edit'),
    queryFn: () => api.get(`${url}?page=${page}`, claimFormsSchema),
    staleTime: 0,
    refetchOnWindowFocus: false,
  });
}

/** What a file would have now. `undefined` while the form is not complete. */
export function useClaimPreview(query: ClaimPreviewQuery | undefined) {
  const url = useCompany().path('claims/preview');
  return useQuery({
    queryKey: [url, query],
    enabled: query !== undefined,
    queryFn: () =>
      api.get(`${url}?${new URLSearchParams({ ...query }).toString()}`, claimPreviewSchema),
    staleTime: 0,
  });
}

/** Claims, invoices and prices of trips show each other. */
function useRefresh() {
  const { path } = useCompany();
  const client = useQueryClient();
  return () =>
    client.invalidateQueries({
      predicate: ({ queryKey: [key] }) =>
        typeof key === 'string' &&
        ['claims', 'invoices', 'charges'].some((part) => key.startsWith(path(part))),
    });
}

export function useCreateClaims() {
  const { path } = useCompany();
  return useMutation({
    mutationFn: (input: NewClaimBatchInput) =>
      api.submit('POST', path('claims/batches'), input, z.object({ id: z.string() })),
    onSettled: useRefresh(),
  });
}

interface AnswerFileStep {
  readonly save: boolean;
  readonly read: () => Promise<string>;
}

/** Checks or saves a file of a payer. The answer has its content, because it is sent twice. */
export function useAnswerFile() {
  const { path } = useCompany();
  const refresh = useRefresh();
  return useMutation({
    mutationFn: async ({ save, read }: AnswerFileStep) => {
      const content = await read();
      const result = await api.submit(
        'POST',
        path('claims/answer-file'),
        { content, save },
        answerFileResultSchema,
      );
      return { content, result };
    },
    onSettled: (_data, _error, { save }) => (save ? refresh() : undefined),
  });
}

/** Creates a file that asks the payer to cancel claims of this one. */
export function useVoidClaims(id: string) {
  const { path } = useCompany();
  return useMutation({
    mutationFn: (input: VoidClaimsInput) =>
      api.submit('POST', path(`claims/batches/${id}/void`), input, z.object({ id: z.string() })),
    onSettled: useRefresh(),
  });
}

export interface ClaimStep {
  /** Comes after the address of the file, for example `/sent`. */
  readonly rest: string;
  readonly body: unknown;
}

export function useClaimStep(id: string) {
  const { path } = useCompany();
  return useMutation({
    mutationFn: ({ rest, body }: ClaimStep) =>
      api.send('POST', path(`claims/batches/${id}${rest}`), body),
    // Also after an error: another person may have just changed the claims.
    onSettled: useRefresh(),
  });
}

export function useClaimDownload(id: string) {
  const { path } = useCompany();
  return useMutation({
    mutationFn: async () => {
      const { name, content } = await api.get(
        path(`claims/batches/${id}/file`),
        claimDownloadSchema,
      );
      saveFile(new TextEncoder().encode(content), name);
    },
  });
}
