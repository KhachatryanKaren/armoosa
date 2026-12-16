import { alertsSchema, type Alert, type HandleAlertInput } from '@armoosa/contracts';
import { isMyWork } from '@armoosa/domain';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCompany } from '@/features/auth/session';
import { useDispatchers } from '@/features/dispatchers/queries';
import { api } from '@/lib/api-client';
import { useAlertSound } from './alert-sound';

/** Alerts also appear when time passes and nobody changes anything, so every open page asks. */
const REFRESH_MS = 30_000;

export const alertKey = ({ kind, subjectId, moment }: HandleAlertInput): string =>
  `${kind}:${subjectId}:${moment}`;

/** The same question on every page, so it is sent once. Nothing without the right for dispatch. */
export function useAlerts() {
  const { can, path } = useCompany();
  const url = path('alerts');
  const hasSound = useAlertSound();
  return useQuery({
    queryKey: [url],
    enabled: can('dispatch:view'),
    queryFn: () => api.get(url, alertsSchema),
    refetchInterval: REFRESH_MS,
    // A sound is most useful while another tab is in front.
    refetchIntervalInBackground: hasSound,
  });
}

/** Alerts that still need somebody, without those that other dispatchers look after. */
export function useMyOpenAlerts(): readonly Alert[] {
  const { can, user } = useCompany();
  const { data = [] } = useAlerts();
  const dispatchers = useDispatchers(can('dispatch:view'));
  // Somebody who lost access to dispatch cannot look after anything, so their work is nobody's.
  const working = (ids: readonly string[]) =>
    ids.filter((id) => dispatchers.data?.find(({ userId }) => userId === id)?.canDispatch);
  return data.filter(
    ({ handled, dispatcherIds, driverDispatcherIds }) =>
      handled === null && isMyWork(working(dispatcherIds), working(driverDispatcherIds), user.id),
  );
}

export function useHandleAlert() {
  const { path } = useCompany();
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ kind, subjectId, moment }: Alert) =>
      api.send('POST', path('alerts/handle'), { kind, subjectId, moment }),
    // Also after an error: another person may have been faster.
    onSettled: () => client.invalidateQueries({ queryKey: [path('alerts')] }),
  });
}
