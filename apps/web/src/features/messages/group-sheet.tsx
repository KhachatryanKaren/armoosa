'use client';

import type { Chat } from '@armoosa/contracts';
import { useTranslations } from 'next-intl';
import { usePathname, useRouter } from 'next/navigation';
import { useState } from 'react';
import { Button } from '@/components/button';
import { Notice, Skeleton } from '@/components/feedback';
import { Checkbox, Field, Input, SearchInput } from '@/components/field';
import { Question } from '@/components/question';
import { Sheet } from '@/components/sheet';
import { useCompany } from '@/features/auth/session';
import { useErrorText } from '@/lib/use-error-text';
import { useLeaveGroup, usePeople, useSaveGroup } from './queries';

interface GroupSheetProps {
  /** `null` for a new one. */
  readonly group: Chat | null;
  readonly onClose: () => void;
}

/** The name and the people of a group. */
export function GroupSheet({ group, onClose }: GroupSheetProps) {
  const t = useTranslations('messages');
  const errorText = useErrorText();
  const router = useRouter();
  const pathname = usePathname();
  const { can, user } = useCompany();
  const people = usePeople();
  const save = useSaveGroup(group?.id ?? null);
  const leave = useLeaveGroup(group?.id ?? '');
  const [name, setName] = useState(group?.name ?? '');
  const [chosen, setChosen] = useState<readonly string[]>(
    () => group?.others.map(({ userId }) => userId) ?? [],
  );
  const [search, setSearch] = useState('');
  const [asksToLeave, setAsksToLeave] = useState(false);
  const mayEdit = can('dispatch:edit');

  const others = (people.data ?? []).filter(({ userId }) => userId !== user.id);
  const drivers = others.filter(({ isDriver }) => isDriver).map(({ userId }) => userId);
  const hasAllDrivers = drivers.every((id) => chosen.includes(id));
  const shown = others
    .filter(({ userId }) => mayEdit || chosen.includes(userId))
    .filter((person) => person.name.toLowerCase().includes(search.trim().toLowerCase()));
  const without = (ids: readonly string[]) => chosen.filter((id) => !ids.includes(id));

  return (
    <Sheet
      title={group === null ? t('newGroup') : t('group')}
      closeLabel={t('close')}
      onClose={onClose}
    >
      <form
        className="flex min-h-0 flex-col"
        onSubmit={(event) => {
          event.preventDefault();
          save.mutate(
            { name, userIds: [...chosen] },
            {
              onSuccess: (id) => {
                onClose();
                router.push(`${pathname}?chat=${id}`, { scroll: false });
              },
            },
          );
        }}
      >
        <div className="flex min-h-0 flex-col gap-4 overflow-y-auto p-5">
          {save.isError && <Notice tone="danger">{errorText(save.error)}</Notice>}
          {leave.isError && <Notice tone="danger">{errorText(leave.error)}</Notice>}
          <Field id="groupName" label={t('groupName')} required>
            <Input
              id="groupName"
              value={name}
              maxLength={60}
              readOnly={!mayEdit}
              autoComplete="off"
              onChange={({ target }) => setName(target.value)}
            />
          </Field>
          {mayEdit && <SearchInput label={t('searchPeople')} value={search} onChange={setSearch} />}
          {people.isPending && <Skeleton />}
          {people.isError && <Notice tone="danger">{errorText(people.error)}</Notice>}
          <fieldset disabled={!mayEdit} className="border-line rounded-lg border px-4 py-2">
            <legend className="sr-only">{t('inGroup')}</legend>
            {mayEdit && drivers.length > 1 && search === '' && (
              <Checkbox
                label={<span className="font-semibold">{t('all')}</span>}
                checked={hasAllDrivers}
                onChange={() =>
                  setChosen(hasAllDrivers ? without(drivers) : [...without(drivers), ...drivers])
                }
              />
            )}
            {shown.map(({ userId, name: personName, isDriver, jobTitle }) => (
              <Checkbox
                key={userId}
                label={
                  <>
                    {personName}
                    <span className="text-muted">
                      {` · ${isDriver ? t('driver') : (jobTitle ?? t('office'))}`}
                    </span>
                  </>
                }
                checked={chosen.includes(userId)}
                onChange={({ target }) =>
                  setChosen(target.checked ? [...chosen, userId] : without([userId]))
                }
              />
            ))}
            {people.isSuccess && shown.length === 0 && (
              <p className="text-muted py-2">{t('nobodyFound')}</p>
            )}
          </fieldset>
          <p className="text-muted text-xs">{t('groupText')}</p>
        </div>
        <footer className="border-line flex items-center gap-2 border-t px-5 py-3.5">
          {asksToLeave ? (
            <Question text={t('leaveQuestion')}>
              <Button
                variant="danger"
                busy={leave.isPending}
                onClick={() =>
                  leave.mutate(undefined, {
                    onSuccess: () => router.push(pathname, { scroll: false }),
                  })
                }
              >
                {t('leave')}
              </Button>
              <Button onClick={() => setAsksToLeave(false)}>{t('stay')}</Button>
            </Question>
          ) : (
            <>
              {group !== null && (
                <Button variant="danger" onClick={() => setAsksToLeave(true)}>
                  {t('leave')}
                </Button>
              )}
              <span className="ml-auto" />
              <Button variant="quiet" onClick={onClose}>
                {t(mayEdit ? 'cancel' : 'close')}
              </Button>
              {mayEdit && (
                <Button
                  type="submit"
                  variant="primary"
                  busy={save.isPending}
                  disabled={name.trim() === '' || chosen.length === 0}
                >
                  {t(group === null ? 'createGroup' : 'save')}
                </Button>
              )}
            </>
          )}
        </footer>
      </form>
    </Sheet>
  );
}
