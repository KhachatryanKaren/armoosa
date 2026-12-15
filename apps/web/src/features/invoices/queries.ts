import {
  invoicePageSchema,
  invoicePreviewSchema,
  openedInvoiceSchema,
  type InvoicePreviewQuery,
  type NewInvoiceInput,
} from '@armoosa/contracts';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { useCompany } from '@/features/auth/session';
import { api } from '@/lib/api-client';

export function useInvoices(state: string, page: number) {
  const { path, can } = useCompany();
  const url = path('invoices');
  return useQuery({
    queryKey: [url, state, page],
    enabled: can('invoices:view'),
    queryFn: () => api.get(`${url}?state=${state}&page=${page}`, invoicePageSchema),
    placeholderData: keepPreviousData,
  });
}

export function useOpenedInvoice(id: string) {
  const { path, can } = useCompany();
  const url = path(`invoices/${id}`);
  return useQuery({
    queryKey: [url],
    enabled: can('invoices:view'),
    queryFn: () => api.get(url, openedInvoiceSchema),
    staleTime: 0,
    refetchOnWindowFocus: false,
  });
}

/** What an invoice would have now. `undefined` while the form is not complete. */
export function useInvoicePreview(query: InvoicePreviewQuery | undefined) {
  const url = useCompany().path('invoices/preview');
  return useQuery({
    queryKey: [url, query],
    enabled: query !== undefined,
    queryFn: () =>
      api.get(`${url}?${new URLSearchParams({ ...query }).toString()}`, invoicePreviewSchema),
    staleTime: 0,
  });
}

/** Invoices and prices of trips show each other. */
function useRefresh() {
  const { path } = useCompany();
  const client = useQueryClient();
  return () =>
    client.invalidateQueries({
      predicate: ({ queryKey: [key] }) =>
        typeof key === 'string' &&
        (key.startsWith(path('invoices')) || key.startsWith(path('charges'))),
    });
}

export function useCreateInvoice() {
  const { path } = useCompany();
  return useMutation({
    mutationFn: (input: NewInvoiceInput) =>
      api.submit('POST', path('invoices'), input, z.object({ id: z.string() })),
    onSettled: useRefresh(),
  });
}

export interface InvoiceStep {
  readonly method?: 'POST' | 'DELETE';
  /** Comes after the address of the invoice, for example `/issue`. */
  readonly rest?: string;
  readonly body?: unknown;
}

/** Every change of one saved invoice. */
export function useInvoiceStep(id: string) {
  const { path } = useCompany();
  const refresh = useRefresh();
  return useMutation({
    mutationFn: ({ method = 'POST', rest = '', body }: InvoiceStep) =>
      api.send(method, path(`invoices/${id}${rest}`), body),
    // Also after an error: a price or the invoice may have just changed. A deleted draft is gone.
    onSettled: (_data, error, { method, rest }) =>
      error === null && method === 'DELETE' && rest === undefined ? undefined : refresh(),
  });
}
