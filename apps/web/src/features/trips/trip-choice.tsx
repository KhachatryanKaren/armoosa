'use client';

import type { Trip } from '@armoosa/contracts';
import { nextSteps } from '@armoosa/domain';
import { Ban, UserRoundCog } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/button';
import { Notice } from '@/components/feedback';
import { Field, Input } from '@/components/field';
import { ChoiceBar, type RowChoice } from '@/components/row-choice';
import { Sheet } from '@/components/sheet';
import { useCompany } from '@/features/auth/session';
import { DispatcherForm } from '@/features/dispatchers/dispatcher-form';
import { useFormat } from '@/lib/format';
import { useErrorText } from '@/lib/use-error-text';
import { useCancelMany } from './queries';

/** Whether this person can do anything with several trips. */
export function useCanChooseTrips(): boolean {
  const { can } = useCompany();
  return can('dispatch:edit') || can('dispatcherAssignment:edit');
}

const canBeCancelled = ({ status }: Trip) => nextSteps(status).includes('CANCELLED');

/** What can be done with several trips of the list. */
export function TripChoice({ choice }: { choice: RowChoice<Trip> }) {
  const t = useTranslations('trips.many');
  const dispatchers = useTranslations('dispatchers');
  const { can } = useCompany();
  /** The trips stay as the person has seen them, also when the list changes meanwhile. */
  const [task, setTask] = useState<{
    readonly name: 'cancel' | 'dispatchers';
    readonly trips: readonly Trip[];
  } | null>(null);
  const start = (name: 'cancel' | 'dispatchers') => setTask({ name, trips: choice.chosen });
  const close = () => setTask(null);
  const finish = (text: string) => {
    choice.finish(text);
    close();
  };

  return (
    <>
      <ChoiceBar choice={choice}>
        {can('dispatcherAssignment:edit') && (
          <Button onClick={() => start('dispatchers')}>
            <UserRoundCog aria-hidden className="size-4" />
            {dispatchers('open')}
          </Button>
        )}
        {can('dispatch:edit') && (
          <Button
            variant="danger"
            disabled={!choice.chosen.some(canBeCancelled)}
            onClick={() => start('cancel')}
          >
            <Ban aria-hidden className="size-4" />
            {t('cancel')}
          </Button>
        )}
      </ChoiceBar>
      {task?.name === 'cancel' && <CancelMany trips={task.trips} onClose={close} onDone={finish} />}
      {task?.name === 'dispatchers' && (
        <Sheet
          title={dispatchers('for.trips', { count: task.trips.length })}
          closeLabel={t('close')}
          size="small"
          onClose={close}
        >
          <div className="p-5">
            <DispatcherForm
              kind="trips"
              ids={task.trips.map(({ id }) => id)}
              saved={task.trips.length === 1 ? (task.trips[0]?.dispatcherIds ?? []) : []}
              onDone={close}
              onSaved={() => finish(dispatchers('saved'))}
            />
          </div>
        </Sheet>
      )}
    </>
  );
}

interface CancelManyProps {
  readonly trips: readonly Trip[];
  readonly onClose: () => void;
  readonly onDone: (result: string) => void;
}

function CancelMany({ trips, onClose, onDone }: CancelManyProps) {
  const t = useTranslations('trips.many');
  const trip = useTranslations('trips');
  const errorText = useErrorText();
  const format = useFormat();
  const cancel = useCancelMany();
  const [note, setNote] = useState('');
  const open = trips.filter(canBeCancelled);
  const others = trips.length - open.length;
  const submit = () =>
    cancel.mutate(
      { items: open.map(({ id, status }) => ({ tripId: id, from: status })), note },
      {
        onSuccess: ({ cancelled, refused }) =>
          onDone(
            [
              t('cancelled', { count: cancelled }),
              ...(refused.length > 0 ? [t('refused', { count: refused.length })] : []),
            ].join(' '),
          ),
      },
    );

  return (
    <Sheet
      title={t('question', { count: open.length })}
      closeLabel={t('close')}
      size="small"
      onClose={onClose}
    >
      <form
        className="flex min-h-0 flex-1 flex-col"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <div className="flex flex-1 flex-col gap-4 overflow-y-auto p-5">
          {cancel.isError && <Notice tone="danger">{errorText(cancel.error)}</Notice>}
          {others > 0 && <Notice>{t('others', { count: others })}</Notice>}
          <Field id="cancel-note" label={trip('note')} hint={t('noteHint')}>
            <Input
              id="cancel-note"
              aria-describedby="cancel-note-hint"
              maxLength={300}
              value={note}
              onChange={({ target }) => setNote(target.value)}
            />
          </Field>
          <ul className="border-line divide-line divide-y rounded-lg border">
            {open.map(({ id, number, memberName, serviceDate, pickupAt }) => (
              <li key={id} className="flex flex-wrap justify-between gap-x-4 px-3.5 py-2.5">
                <span className="font-medium">{memberName}</span>
                <span className="text-muted tabular-nums">
                  {[
                    format.day(serviceDate),
                    pickupAt === null ? trip('noTime') : format.time(pickupAt),
                    `#${number}`,
                  ].join(' · ')}
                </span>
              </li>
            ))}
          </ul>
        </div>
        <footer className="border-line flex justify-end gap-2 border-t px-5 py-3.5">
          <Button onClick={onClose}>{trip('back')}</Button>
          <Button type="submit" variant="danger" busy={cancel.isPending}>
            {t('confirm', { count: open.length })}
          </Button>
        </footer>
      </form>
    </Sheet>
  );
}
