'use client';

import type { MessageThread } from '@armoosa/contracts';
import { ChevronRight, Send, UsersRound } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { usePathname, useRouter } from 'next/navigation';
import { useState } from 'react';
import { Button } from '@/components/button';
import { Notice, Skeleton } from '@/components/feedback';
import { Checkbox, SearchInput } from '@/components/field';
import { Sheet } from '@/components/sheet';
import { useCompany } from '@/features/auth/session';
import { useErrorText } from '@/lib/use-error-text';
import { Avatar } from '@/components/avatar';
import { MessageForm } from './message-form';
import { useOpenPair, usePeople, useSendToDrivers } from './queries';

interface ComposeSheetProps {
  /** Drivers who can read messages. Empty when this person may not write to them. */
  readonly drivers: readonly MessageThread[];
  readonly onGroup: () => void;
  readonly onClose: () => void;
}

/** Starts a conversation with one person, or leads to the other ways. */
export function ComposeSheet({ drivers, onGroup, onClose }: ComposeSheetProps) {
  const t = useTranslations('messages');
  const errorText = useErrorText();
  const router = useRouter();
  const pathname = usePathname();
  const { can, user } = useCompany();
  const people = usePeople();
  const openPair = useOpenPair();
  const [search, setSearch] = useState('');
  const [isToSeveral, setIsToSeveral] = useState(false);

  if (isToSeveral) {
    return <SeveralDrivers drivers={drivers} onClose={onClose} />;
  }
  const show = (query: string) => {
    onClose();
    router.push(`${pathname}?${query}`, { scroll: false });
  };
  const colleagues = (people.data ?? [])
    .filter(({ userId, isDriver }) => !isDriver && userId !== user.id)
    .map(({ userId, name, jobTitle }) => ({
      id: userId,
      name,
      text: jobTitle ?? t('office'),
      open: () => openPair.mutate(userId, { onSuccess: ({ id }) => show(`chat=${id}`) }),
    }));
  const all = [
    ...colleagues,
    ...drivers.map(({ driverId, driverName }) => ({
      id: driverId,
      name: driverName,
      text: t('driver'),
      open: () => show(`driver=${driverId}`),
    })),
  ].sort((one, other) => one.name.localeCompare(other.name));
  const shown = all.filter(({ name }) => name.toLowerCase().includes(search.trim().toLowerCase()));

  return (
    <Sheet title={t('newMessage')} closeLabel={t('close')} onClose={onClose}>
      <div className="flex min-h-0 flex-col gap-4 overflow-y-auto p-5">
        {openPair.isError && <Notice tone="danger">{errorText(openPair.error)}</Notice>}
        {people.isError && <Notice tone="danger">{errorText(people.error)}</Notice>}
        <div className="flex flex-wrap items-center gap-2">
          <SearchInput label={t('searchPeople')} value={search} onChange={setSearch} />
          {can('dispatch:edit') && all.length > 0 && (
            <Button onClick={onGroup}>
              <UsersRound aria-hidden className="size-4" />
              {t('asGroup')}
            </Button>
          )}
          {drivers.length > 1 && (
            <Button onClick={() => setIsToSeveral(true)}>
              <Send aria-hidden className="size-4" />
              {t('toSeveral')}
            </Button>
          )}
        </div>
        {people.isPending && <Skeleton />}
        {people.isSuccess && shown.length === 0 && (
          <p className="text-muted">{t(all.length === 0 ? 'noPeople' : 'nobodyFound')}</p>
        )}
        {shown.length > 0 && (
          <ul
            aria-label={t('toOne')}
            className="divide-line border-line divide-y rounded-lg border"
          >
            {shown.map(({ id, name, text, open }) => (
              <li key={id}>
                <button
                  type="button"
                  disabled={openPair.isPending}
                  onClick={open}
                  className="hover:bg-hover flex w-full items-center gap-3 px-4 py-2.5 text-left"
                >
                  <Avatar name={name} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{name}</span>
                    <span className="text-muted block truncate text-xs">{text}</span>
                  </span>
                  <ChevronRight aria-hidden className="text-muted size-4" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Sheet>
  );
}

interface SeveralDriversProps extends Pick<ComposeSheetProps, 'drivers' | 'onClose'> {
  /** Drivers that are chosen at the start. All of them when it is missing. */
  readonly chosenFirst?: readonly string[];
  /** Only after sending. Usually the same as `onClose`. */
  readonly onSent?: (count: number) => void;
}

/** One text for several drivers, for example about the weather. */
export function SeveralDrivers({
  drivers,
  chosenFirst,
  onClose,
  onSent = onClose,
}: SeveralDriversProps) {
  const t = useTranslations('messages');
  const send = useSendToDrivers();
  const [chosen, setChosen] = useState<readonly string[]>(() =>
    drivers.map(({ driverId }) => driverId).filter((id) => chosenFirst?.includes(id) ?? true),
  );
  const unreachable = (chosenFirst ?? []).filter((id) =>
    drivers.every(({ driverId }) => driverId !== id),
  ).length;
  const isAll = chosen.length === drivers.length;
  return (
    <Sheet title={t('toMany')} closeLabel={t('close')} onClose={onClose}>
      <div className="flex min-h-0 flex-col gap-4 p-5">
        {unreachable > 0 && <Notice>{t('someNoLogin', { count: unreachable })}</Notice>}
        {drivers.length > 0 && (
          <>
            <p className="text-muted">{t('toManyText')}</p>
            <fieldset className="border-line min-h-0 overflow-y-auto rounded-lg border px-4 py-2">
              <legend className="sr-only">{t('drivers')}</legend>
              <Checkbox
                label={<span className="font-semibold">{t('all')}</span>}
                checked={isAll}
                onChange={() => setChosen(isAll ? [] : drivers.map(({ driverId }) => driverId))}
              />
              {drivers.map(({ driverId, driverName }) => (
                <Checkbox
                  key={driverId}
                  label={driverName}
                  checked={chosen.includes(driverId)}
                  onChange={({ target }) =>
                    setChosen(
                      target.checked
                        ? [...chosen, driverId]
                        : chosen.filter((other) => other !== driverId),
                    )
                  }
                />
              ))}
            </fieldset>
            <MessageForm
              action={chosen.length > 1 ? t('sendMany', { count: chosen.length }) : t('send')}
              disabled={chosen.length === 0}
              onSend={async (message) => {
                await send.mutateAsync({ ...message, driverIds: [...chosen] });
                onSent(chosen.length);
              }}
            />
          </>
        )}
      </div>
    </Sheet>
  );
}
