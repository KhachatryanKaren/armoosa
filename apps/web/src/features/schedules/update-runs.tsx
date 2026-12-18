'use client';

import { runDifferencesSchema, updatedRunsSchema, type RunDifference } from '@armoosa/contracts';
import { weekdayOf } from '@armoosa/domain';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/button';
import { Badge, EmptyState, Notice, Skeleton } from '@/components/feedback';
import { useCompany } from '@/features/auth/session';
import { useRecordText } from '@/features/records/use-record-text';
import { api } from '@/lib/api-client';
import { useFormat } from '@/lib/format';
import { useErrorText } from '@/lib/use-error-text';

function useDifferences(scheduleId: string) {
  const url = useCompany().path(`schedules/runs/${scheduleId}/differences`);
  return {
    queryKey: [url],
    queryFn: () => api.get(url, runDifferencesSchema),
    staleTime: 0,
  };
}

/** Tells whether created runs of a schedule are different now, for example after saving it. */
export function useHasDifferences(scheduleId: string): () => Promise<boolean> {
  const client = useQueryClient();
  const query = useDifferences(scheduleId);
  return async () => {
    try {
      return (await client.fetchQuery(query)).length > 0;
    } catch {
      // The schedule is saved already. The list can still be opened with its button.
      return false;
    }
  };
}

interface UpdateRunsProps {
  readonly scheduleId: string;
  /** The schedule was saved a moment ago. */
  readonly afterSave: boolean;
  readonly onBack: () => void;
}

/** Lets a person choose which created runs follow their changed schedule. */
export function UpdateRuns({ scheduleId, afterSave, onBack }: UpdateRunsProps) {
  const t = useTranslations('schedules.updateRuns');
  const errorText = useErrorText();
  const { path } = useCompany();
  const client = useQueryClient();
  const differences = useQuery(useDifferences(scheduleId));
  /** Only what the person has changed. The rest follows `isUsual`. */
  const [choices, setChoices] = useState<Readonly<Record<string, boolean>>>({});
  const update = useMutation({
    mutationFn: (runIds: readonly string[]) =>
      api.submit(
        'POST',
        path(`schedules/runs/${scheduleId}/update`),
        { runIds },
        updatedRunsSchema,
      ),
    // Also after a refusal, because then the list is old.
    onSettled: () =>
      client.invalidateQueries({ predicate: ({ queryKey }) => queryKey[1] !== 'one' }),
  });

  // A change by hand can be on purpose, so it is kept unless the person decides otherwise.
  const isUsual = ({ blocked, changedByHand }: RunDifference) => blocked === null && !changedByHand;
  const list = differences.data ?? [];
  const isChosen = (item: RunDifference) =>
    item.blocked === null && (choices[item.runId] ?? isUsual(item));
  const chosen = list.filter(isChosen).map(({ runId }) => runId);
  let leaveText: 'back' | 'close' | 'leave' = 'back';
  if (afterSave) {
    leaveText = update.isSuccess ? 'close' : 'leave';
  }
  const isOpen = !update.isSuccess && list.length > 0;

  return (
    <form
      className="flex min-h-0 flex-1 flex-col"
      onSubmit={(event) => {
        event.preventDefault();
        update.mutate(chosen);
      }}
    >
      <div className="flex flex-1 flex-col gap-4 overflow-y-auto p-5">
        <h3 className="font-semibold">
          {t(afterSave && !update.isSuccess ? 'titleAfterSave' : 'title')}
        </h3>
        {differences.isPending && <Skeleton rows={4} />}
        {differences.isError && <Notice tone="danger">{errorText(differences.error)}</Notice>}
        {update.isError && <Notice tone="danger">{errorText(update.error)}</Notice>}
        {update.isSuccess && (
          <div role="status" className="flex flex-col gap-1 font-semibold">
            {update.data.updated > 0 && <p>{t('updated', { count: update.data.updated })}</p>}
            {update.data.cancelled > 0 && <p>{t('cancelled', { count: update.data.cancelled })}</p>}
          </div>
        )}
        {!update.isSuccess && differences.isSuccess && list.length === 0 && (
          <EmptyState title={t('emptyTitle')} text={t('emptyText')} />
        )}
        {isOpen && (
          <>
            <p className="text-muted">{t('text')}</p>
            <ul className="border-line divide-line divide-y rounded-lg border">
              {list.map((item) => (
                <li key={item.runId}>
                  <DifferenceRow
                    item={item}
                    checked={isChosen(item)}
                    onChange={(checked) => setChoices({ ...choices, [item.runId]: checked })}
                  />
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
      <footer className="border-line flex flex-wrap justify-end gap-2 border-t px-5 py-3.5">
        <Button onClick={onBack}>{t(leaveText)}</Button>
        {isOpen && (
          <Button
            type="submit"
            variant="primary"
            busy={update.isPending}
            disabled={chosen.length === 0}
          >
            {t('confirm', { count: chosen.length })}
          </Button>
        )}
      </footer>
    </form>
  );
}

interface DifferenceRowProps {
  readonly item: RunDifference;
  readonly checked: boolean;
  readonly onChange: (checked: boolean) => void;
}

function DifferenceRow({ item, checked, onChange }: DifferenceRowProps) {
  const t = useTranslations('schedules.updateRuns');
  const text = useRecordText();
  const format = useFormat();
  const { day, action, changes, trips, changedByHand, blocked } = item;

  const show = (field: string, value: string | number | null) => {
    if (value === null || value === '') {
      return '–';
    }
    if (field === 'breaks') {
      // They are in the order of the shift already.
      const breaks = String(value).split(', ');
      return breaks.map((one) => format.breaks('00:00', [one])).join(', ');
    }
    return field === 'startTime' || field === 'endTime'
      ? format.clockTime(String(value))
      : String(value);
  };

  return (
    <label className="flex gap-3 px-4 py-3">
      <input
        type="checkbox"
        className="accent-accent mt-0.5 size-4 shrink-0"
        checked={checked}
        disabled={blocked !== null}
        onChange={({ target }) => onChange(target.checked)}
      />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="font-medium">
            {format.weekday(weekdayOf(day))}, {format.day(day)}
          </span>
          <span className="text-muted">{t('trips', { count: trips })}</span>
          {changedByHand && <Badge tone="warning">{t('changedByHand')}</Badge>}
        </span>
        {action === 'cancel' && <span>{t('cancel')}</span>}
        {changes.map(({ field, before, after }) => (
          <span key={field} className="break-words">
            <span className="text-muted">{text.field(field)}: </span>
            {show(field, before)} → {show(field, after)}
          </span>
        ))}
        {blocked !== null && <span className="text-warning">{t(`blocked.${blocked}`)}</span>}
      </span>
    </label>
  );
}
