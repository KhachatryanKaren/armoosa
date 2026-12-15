'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/button';
import { Notice, Skeleton } from '@/components/feedback';
import { Checkbox } from '@/components/field';
import { useErrorText } from '@/lib/use-error-text';
import { useDispatchers, useDriverDispatchers, useSetDispatchers } from './queries';

interface DispatcherFormProps {
  readonly kind: 'drivers' | 'trips';
  readonly id: string;
  readonly saved: readonly string[];
  readonly onDone: () => void;
}

/** Chooses the people who look after a driver or a trip. */
export function DispatcherForm({ kind, id, saved, onDone }: DispatcherFormProps) {
  const t = useTranslations('dispatchers');
  const errorText = useErrorText();
  const people = useDispatchers();
  const save = useSetDispatchers(kind, id);
  const [chosen, setChosen] = useState<readonly string[]>(saved);

  // People without access to dispatch can only be taken away.
  const offered = (people.data ?? []).filter(
    ({ userId, canDispatch }) => canDispatch || saved.includes(userId),
  );

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        const known = offered.map(({ userId }) => userId).filter((each) => chosen.includes(each));
        save.mutate(known, { onSuccess: onDone });
      }}
    >
      <fieldset className="flex flex-col gap-1">
        <legend className="font-semibold">{t('title')}</legend>
        <p className="text-muted mb-1">{t(`text.${kind}`)}</p>
        {people.isPending && <Skeleton rows={2} />}
        {people.isError && <Notice tone="danger">{errorText(people.error)}</Notice>}
        <div className="max-h-60 overflow-y-auto">
          {offered.map(({ userId, name, canDispatch }) => (
            <Checkbox
              key={userId}
              label={canDispatch ? name : t('noAccess', { name })}
              checked={chosen.includes(userId)}
              onChange={({ target }) =>
                setChosen(
                  target.checked ? [...chosen, userId] : chosen.filter((each) => each !== userId),
                )
              }
            />
          ))}
        </div>
      </fieldset>
      {save.isError && <Notice tone="danger">{errorText(save.error)}</Notice>}
      <div className="flex justify-end gap-2">
        <Button onClick={onDone}>{t('back')}</Button>
        <Button type="submit" variant="primary" busy={save.isPending} disabled={!people.isSuccess}>
          {t('save')}
        </Button>
      </div>
    </form>
  );
}

/** The same form for a driver, whose people are loaded first. */
export function DriverDispatchers({ driverId, onDone }: { driverId: string; onDone: () => void }) {
  const errorText = useErrorText();
  const saved = useDriverDispatchers(driverId);
  return (
    <div className="p-5">
      {saved.isPending && <Skeleton rows={3} />}
      {saved.isError && <Notice tone="danger">{errorText(saved.error)}</Notice>}
      {/* Saving loads the people again. The form must stay then, or it could not close itself. */}
      {saved.isSuccess && saved.isFetchedAfterMount && (
        <DispatcherForm kind="drivers" id={driverId} saved={saved.data.userIds} onDone={onDone} />
      )}
    </div>
  );
}
