import {
  chargePageSchema,
  openedChargeSchema,
  readyChargesSchema,
  type SaveChargeInput,
  type SaveChargesInput,
} from '@armoosa/contracts';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCompany } from '@/features/auth/session';
import { api } from '@/lib/api-client';

const queryOf = (filter: Readonly<Record<string, string>>) =>
  new URLSearchParams(Object.entries(filter).filter(([, value]) => value !== '')).toString();

export function useCharges(filter: Readonly<Record<string, string>>) {
  const { path, can } = useCompany();
  const url = path('charges');
  return useQuery({
    queryKey: [url, filter],
    enabled: can('invoices:view'),
    queryFn: () => api.get(`${url}?${queryOf(filter)}`, chargePageSchema),
    placeholderData: keepPreviousData,
  });
}

/** Trips that can get their first price together. */
export function useReadyCharges(filter: Readonly<Record<string, string>>) {
  const url = useCompany().path('charges/ready');
  return useQuery({
    queryKey: [url, filter],
    queryFn: () => api.get(`${url}?${queryOf(filter)}`, readyChargesSchema),
    staleTime: 0,
    refetchOnWindowFocus: false,
  });
}

export function useOpenedCharge(tripId: string) {
  const url = useCompany().path(`charges/${tripId}`);
  return useQuery({
    queryKey: [url],
    queryFn: () => api.get(url, openedChargeSchema),
    staleTime: 0,
    refetchOnWindowFocus: false,
  });
}

/** Also after an error: the prices or the trip may have just changed. */
function useRefresh() {
  const { path } = useCompany();
  const client = useQueryClient();
  return () =>
    client.invalidateQueries({
      predicate: ({ queryKey: [key] }) =>
        typeof key === 'string' && key.startsWith(path('charges')),
    });
}

export function useSaveCharge(tripId: string) {
  const { path } = useCompany();
  return useMutation({
    mutationFn: (input: SaveChargeInput) => api.send('PUT', path(`charges/${tripId}`), input),
    onSettled: useRefresh(),
  });
}

export function useSaveCharges() {
  const { path } = useCompany();
  return useMutation({
    mutationFn: (items: SaveChargesInput['items']) => api.send('POST', path('charges'), { items }),
    onSettled: useRefresh(),
  });
}

/** Asks for an approval, or answers with `/answer`. */
export function useApproval(tripId: string) {
  const { path } = useCompany();
  return useMutation({
    mutationFn: ({ rest, body }: { rest: string; body: object }) =>
      api.send('POST', path(`charges/${tripId}/approval${rest}`), body),
    onSettled: useRefresh(),
  });
}
