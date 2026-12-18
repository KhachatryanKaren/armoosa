import {
  assignedManySchema,
  cancelledManySchema,
  openedTripSchema,
  runSuggestionsSchema,
  tripPageSchema,
  tripSchema,
  type AssignManyInput,
  type CancelManyInput,
  type CorrectDetailsInput,
  type NewTripInput,
  type OutsideTripInput,
  type TripInput,
  type TripStep,
} from '@armoosa/contracts';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { useCompany } from '@/features/auth/session';
import { api } from '@/lib/api-client';

export function useTrips(filter: Readonly<Record<string, string>>) {
  const url = useCompany().path('trips');
  return useQuery({
    queryKey: [url, filter],
    queryFn: () => {
      const filled = Object.entries(filter).filter(([, value]) => value !== '');
      return api.get(`${url}?${new URLSearchParams(filled).toString()}`, tripPageSchema);
    },
    placeholderData: keepPreviousData,
  });
}

export function useOpenedTrip(id: string | null) {
  const url = useCompany().path(`trips/${id}`);
  return useQuery({
    queryKey: [url],
    enabled: id !== null,
    queryFn: () => api.get(url, openedTripSchema),
    staleTime: 0,
    refetchOnWindowFocus: false,
  });
}

/** Trips are shown on several pages, so every change refreshes all of them. */
function useRefreshTrips() {
  const client = useQueryClient();
  const { path } = useCompany();
  return () =>
    client.invalidateQueries({
      predicate: ({ queryKey: [key] }) =>
        typeof key === 'string' &&
        [path('trips'), path('board'), path('charges')].some((url) => key.startsWith(url)),
    });
}

export function useSaveTrip(id: string | null) {
  const { path } = useCompany();
  return useMutation({
    mutationFn: async (input: NewTripInput | TripInput): Promise<void> => {
      await (id === null
        ? api.submit('POST', path('trips'), input, z.array(tripSchema))
        : api.submit('PUT', path(`trips/${id}`), input, tripSchema));
    },
    onSuccess: useRefreshTrips(),
  });
}

export function useSaveOutsideTrip() {
  const { path } = useCompany();
  return useMutation({
    mutationFn: async (input: OutsideTripInput): Promise<void> => {
      await api.submit('POST', path('trips/outside'), input, tripSchema);
    },
    onSuccess: useRefreshTrips(),
  });
}

export function useTripStep(id: string) {
  const { path } = useCompany();
  const refresh = useRefreshTrips();
  return useMutation({
    mutationFn: (step: Partial<TripStep>) =>
      api.submit('POST', path(`trips/${id}/step`), step, tripSchema),
    // Also after an error: the trip may have been changed by someone else.
    onSettled: refresh,
  });
}

export function useCorrectTrip(id: string) {
  const { path } = useCompany();
  const refresh = useRefreshTrips();
  return useMutation({
    mutationFn: (input: Readonly<Record<string, string>>) =>
      api.submit('POST', path(`trips/${id}/correct`), input, tripSchema),
    onSettled: refresh,
  });
}

export function useCorrectDetails(id: string) {
  const { path } = useCompany();
  const refresh = useRefreshTrips();
  return useMutation({
    mutationFn: async (input: CorrectDetailsInput): Promise<void> => {
      await api.submit('POST', path(`trips/${id}/correct-details`), input, tripSchema);
    },
    onSuccess: refresh,
  });
}

export function useAssignTrip() {
  const { path } = useCompany();
  const refresh = useRefreshTrips();
  return useMutation({
    mutationFn: ({ tripId, runId }: { tripId: string; runId: string | null }) =>
      api.submit('PUT', path(`trips/${tripId}/run`), { runId }, tripSchema),
    onSettled: refresh,
  });
}

export function useCancelMany() {
  const { path } = useCompany();
  return useMutation({
    mutationFn: (input: CancelManyInput) =>
      api.submit('POST', path('trips/cancel'), input, cancelledManySchema),
    onSettled: useRefreshTrips(),
  });
}

/** Asked once when the page opens, so a suggestion never changes while a person checks it. */
export function useRunSuggestions(day: string) {
  const url = useCompany().path('board');
  return useQuery({
    queryKey: ['run-suggestions', url, day],
    queryFn: () => api.get(`${url}/suggestions?date=${day}`, runSuggestionsSchema),
    staleTime: Infinity,
    gcTime: 0,
    refetchOnReconnect: false,
  });
}

export function useAssignMany() {
  const { path } = useCompany();
  const refresh = useRefreshTrips();
  return useMutation({
    mutationFn: (items: AssignManyInput['items']) =>
      api.submit('POST', path('board/assign'), { items }, assignedManySchema),
    onSettled: refresh,
  });
}
