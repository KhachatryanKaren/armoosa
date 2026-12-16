'use client';

import { signedInDevicesSchema } from '@armoosa/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Monitor, Smartphone } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/button';
import { Badge, Notice, Skeleton } from '@/components/feedback';
import { api } from '@/lib/api-client';
import { useFormat } from '@/lib/format';
import { useErrorText } from '@/lib/use-error-text';
import { describeDevice } from './describe-device';

export const DEVICES_URL = '/auth/devices';

/** Where this person is signed in. An unknown device can be signed out here. */
export function DeviceList() {
  const t = useTranslations('devices');
  const errorText = useErrorText();
  const format = useFormat();
  const client = useQueryClient();
  const devices = useQuery({
    queryKey: [DEVICES_URL],
    queryFn: () => api.get(DEVICES_URL, signedInDevicesSchema),
  });
  const refresh = () => client.invalidateQueries({ queryKey: [DEVICES_URL] });
  const signOut = useMutation({
    mutationFn: (id: string) => api.send('DELETE', `${DEVICES_URL}/${id}`),
    // The device may have signed out by itself meanwhile, so the list is read again in any case.
    onSettled: refresh,
  });
  const signOutOthers = useMutation({
    mutationFn: () => api.send('POST', `${DEVICES_URL}/sign-out-others`),
    onSettled: refresh,
  });

  if (devices.isPending) {
    return <Skeleton rows={3} />;
  }
  if (devices.data === undefined) {
    return <Notice tone="danger">{errorText(devices.error)}</Notice>;
  }
  const name = (userAgent: string | null) => {
    const { program, system } = describeDevice(userAgent);
    const programName = program === 'driverApp' ? t('driverApp') : (program ?? t('unknown'));
    return system === null ? programName : t('onSystem', { program: programName, system });
  };
  const problem = signOut.error ?? signOutOthers.error;

  return (
    <div className="flex flex-col items-start gap-4">
      <p className="text-muted max-w-prose">{t('text')}</p>
      {problem !== null && <Notice tone="danger">{errorText(problem)}</Notice>}
      <ul className="divide-line border-line w-full divide-y border-y">
        {devices.data.map(({ id, isCurrent, userAgent, ip, lastUsedAt, signedInAt }) => {
          const Icon = describeDevice(userAgent).isPhone ? Smartphone : Monitor;
          return (
            <li key={id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
              <Icon aria-hidden className="text-muted size-5 shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2 font-medium">
                  {name(userAgent)}
                  {isCurrent && <Badge tone="good">{t('current')}</Badge>}
                </p>
                <p className="text-muted text-xs">
                  {t('details', {
                    used: format.moment(lastUsedAt),
                    signedIn: format.moment(signedInAt),
                    ip: ip ?? '–',
                  })}
                </p>
              </div>
              {!isCurrent && (
                <Button
                  className="min-h-8"
                  aria-label={t('signOutNamed', { name: name(userAgent) })}
                  busy={signOut.isPending && signOut.variables === id}
                  onClick={() => signOut.mutate(id)}
                >
                  {t('signOut')}
                </Button>
              )}
            </li>
          );
        })}
      </ul>
      {devices.data.length > 1 && (
        <Button
          variant="danger"
          busy={signOutOthers.isPending}
          onClick={() => signOutOthers.mutate()}
        >
          {t('signOutOthers')}
        </Button>
      )}
    </div>
  );
}
