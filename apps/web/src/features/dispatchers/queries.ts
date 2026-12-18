import { dispatchersSchema, responsibleSchema } from '@armoosa/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCompany } from '@/features/auth/session';
import { api } from '@/lib/api-client';

export function useDispatchers(enabled = true) {
  const url = useCompany().path('dispatchers');
  return useQuery({
    queryKey: [url],
    enabled,
    queryFn: () => api.get(url, dispatchersSchema),
    staleTime: 60_000,
  });
}

/** Readable names of these people, for example "Anna Demo, Bo Li". Empty when there are none. */
export function useDispatcherNames(): (ids: readonly string[]) => string {
  const { data = [] } = useDispatchers();
  return (ids) =>
    data
      .filter(({ userId }) => ids.includes(userId))
      .map(({ name }) => name)
      .join(', ');
}

export function useDriverDispatchers(driverId: string) {
  const url = useCompany().path(`drivers/${driverId}/dispatchers`);
  return useQuery({
    queryKey: [url],
    queryFn: () => api.get(url, responsibleSchema),
    staleTime: 0,
    refetchOnWindowFocus: false,
  });
}

export function useSetDispatchers(kind: 'drivers' | 'trips', ids: readonly string[]) {
  const { path } = useCompany();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (userIds: readonly string[]) =>
      api.send('PUT', path(`dispatchers/${kind}`), { ids, userIds }),
    // A driver's people are shown on the board and in the trips of that driver.
    onSuccess: () =>
      client.invalidateQueries({
        predicate: ({ queryKey: [key] }) =>
          typeof key === 'string' &&
          [path('trips'), path('board'), path('drivers')].some((url) => key.startsWith(url)),
      }),
  });
}
