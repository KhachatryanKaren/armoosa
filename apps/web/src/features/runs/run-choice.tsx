'use client';

import { changedRunsSchema, MAX_CHOSEN_RUNS, type ChangedRuns } from '@armoosa/contracts';
import { useMutation } from '@tanstack/react-query';
import { Ban, UserRoundCog } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState, type ReactNode } from 'react';
import { Button } from '@/components/button';
import { Notice } from '@/components/feedback';
import { Field, fieldAria, SwitchField } from '@/components/field';
import { ChoiceBar, type RowChoice } from '@/components/row-choice';
import { Sheet } from '@/components/sheet';
import { useCompany } from '@/features/auth/session';
import { useRefresh } from '@/features/records/queries';
import { ReferencePicker } from '@/features/records/reference-picker';
import { useRecordText } from '@/features/records/use-record-text';
import { api, ApiError } from '@/lib/api-client';
import { useErrorText, useFieldErrorText } from '@/lib/use-error-text';

type TaskName = 'change' | 'cancel';

/** What can be done with several runs of the list. */
export function RunChoice({ choice }: { readonly choice: RowChoice<{ id: string }> }) {
  const t = useTranslations('runList');
  /** The runs stay as the person has seen them, also when the list changes meanwhile. */
  const [task, setTask] = useState<{
    readonly name: TaskName;
    readonly ids: readonly string[];
  } | null>(null);
  const start = (name: TaskName) => setTask({ name, ids: choice.chosen.map(({ id }) => id) });
  const close = () => setTask(null);
  const finish =
    (name: 'changed' | 'cancelled') =>
    ({ changed, closed, withTrips }: ChangedRuns) => {
      choice.finish(
        [
          t(name, { count: changed }),
          ...(closed > 0 ? [t('closed', { count: closed })] : []),
          ...(withTrips > 0 ? [t('withTrips', { count: withTrips })] : []),
        ].join(' '),
      );
      close();
    };

  return (
    <>
      <ChoiceBar choice={choice}>
        <Button onClick={() => start('change')}>
          <UserRoundCog aria-hidden className="size-4" />
          {t('change')}
        </Button>
        <Button variant="danger" onClick={() => start('cancel')}>
          <Ban aria-hidden className="size-4" />
          {t('cancel')}
        </Button>
      </ChoiceBar>
      {task?.name === 'change' && (
        <ChangeRuns ids={task.ids} onClose={close} onDone={finish('changed')} />
      )}
      {task?.name === 'cancel' && (
        <CancelRuns ids={task.ids} onClose={close} onDone={finish('cancelled')} />
      )}
    </>
  );
}

interface TaskProps {
  readonly ids: readonly string[];
  readonly onClose: () => void;
  readonly onDone: (result: ChangedRuns) => void;
}

function useChangeRuns(onSuccess: (result: ChangedRuns) => void) {
  const { path } = useCompany();
  const refresh = useRefresh();
  return useMutation({
    mutationFn: async ({ ids, ...change }: { ids: readonly string[]; action: string }) => {
      const sum = { changed: 0, closed: 0, withTrips: 0 };
      for (let start = 0; start < ids.length; start += MAX_CHOSEN_RUNS) {
        const runIds = ids.slice(start, start + MAX_CHOSEN_RUNS);
        const url = path('runs/many');
        const part = await api.submit('POST', url, { ...change, runIds }, changedRunsSchema);
        sum.changed += part.changed;
        sum.closed += part.closed;
        sum.withTrips += part.withTrips;
      }
      return sum;
    },
    onSuccess,
    onSettled: refresh,
  });
}

function ChangeRuns({ ids, onClose, onDone }: TaskProps) {
  const t = useTranslations('runList');
  const text = useRecordText();
  const errorText = useErrorText();
  const fieldError = useFieldErrorText();
  const change = useChangeRuns(onDone);
  /** Missing: it stays as it is. */
  const [crew, setCrew] = useState<{ driverId?: string; vehicleId?: string }>({});
  const fields = change.error instanceof ApiError ? change.error.fields : {};

  const part = (name: 'driverId' | 'vehicleId', label: string) => {
    const value = crew[name];
    const problem = fieldError(fields[name]);
    return (
      <div className="flex flex-col gap-2">
        <SwitchField
          label={label}
          checked={value !== undefined}
          onChange={({ target }) => setCrew({ ...crew, [name]: target.checked ? '' : undefined })}
        />
        {value !== undefined && (
          <Field id={name} label={text.field(name)} hint={t('nobody')} error={problem}>
            <ReferencePicker
              {...fieldAria(name, problem, t('nobody'))}
              kind={name === 'driverId' ? 'drivers' : 'vehicles'}
              value={value}
              savedName=""
              required={false}
              onChange={(id) => setCrew({ ...crew, [name]: id })}
            />
          </Field>
        )}
      </div>
    );
  };

  return (
    <TaskSheet
      title={t('changeTitle', { count: ids.length })}
      onClose={onClose}
      onSubmit={() =>
        change.mutate({
          action: 'assign',
          ids,
          ...Object.fromEntries(
            Object.entries(crew)
              .filter(([, id]) => id !== undefined)
              .map(([name, id]) => [name, id === '' ? null : id]),
          ),
        })
      }
      button={
        <Button
          type="submit"
          variant="primary"
          busy={change.isPending}
          disabled={crew.driverId === undefined && crew.vehicleId === undefined}
        >
          {t('save')}
        </Button>
      }
    >
      <p className="text-muted">{t('changeText')}</p>
      {change.isError && <Notice tone="danger">{errorText(change.error)}</Notice>}
      {part('driverId', t('changeDriver'))}
      {part('vehicleId', t('changeVehicle'))}
    </TaskSheet>
  );
}

function CancelRuns({ ids, onClose, onDone }: TaskProps) {
  const t = useTranslations('runList');
  const errorText = useErrorText();
  const cancel = useChangeRuns(onDone);
  return (
    <TaskSheet
      title={t('cancelTitle', { count: ids.length })}
      onClose={onClose}
      onSubmit={() => cancel.mutate({ action: 'cancel', ids })}
      button={
        <Button type="submit" variant="danger" busy={cancel.isPending}>
          {t('cancel')}
        </Button>
      }
    >
      <p>{t('cancelText')}</p>
      {cancel.isError && <Notice tone="danger">{errorText(cancel.error)}</Notice>}
    </TaskSheet>
  );
}

interface TaskSheetProps {
  readonly title: string;
  readonly onClose: () => void;
  readonly onSubmit: () => void;
  readonly button: ReactNode;
  readonly children: ReactNode;
}

function TaskSheet({ title, onClose, onSubmit, button, children }: TaskSheetProps) {
  const t = useTranslations('runList');
  return (
    <Sheet title={title} closeLabel={t('close')} size="small" onClose={onClose}>
      <form
        noValidate
        className="flex min-h-0 flex-1 flex-col"
        onSubmit={(event) => {
          event.preventDefault();
          onSubmit();
        }}
      >
        <div className="flex flex-1 flex-col gap-5 overflow-y-auto p-5">{children}</div>
        <footer className="border-line flex justify-end gap-2 border-t px-5 py-3.5">
          <Button onClick={onClose}>{t('back')}</Button>
          {button}
        </footer>
      </form>
    </Sheet>
  );
}
