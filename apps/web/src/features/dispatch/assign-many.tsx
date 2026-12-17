import { MAX_ASSIGNED_AT_ONCE, type BoardRun, type Trip } from '@armoosa/contracts';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/button';
import { EmptyState, Notice, Skeleton } from '@/components/feedback';
import { Checkbox, Input, Select } from '@/components/field';
import { Question } from '@/components/question';
import { Sheet } from '@/components/sheet';
import { useAssignMany, useRunSuggestions } from '@/features/trips/queries';
import { routeOf } from '@/features/trips/trip-status';
import { useFormat } from '@/lib/format';
import { useErrorText } from '@/lib/use-error-text';

interface AssignManyProps {
  readonly day: string;
  /** Trips without a run. */
  readonly trips: readonly Trip[];
  /** Runs that still take trips. */
  readonly runs: readonly BoardRun[];
  readonly onClose: () => void;
}

/** Runs for many trips on one page: suggested by the app, checked and saved by a person. */
export function AssignMany({ day, trips, runs, onClose }: AssignManyProps) {
  const t = useTranslations('dispatch.many');
  const dispatch = useTranslations('dispatch');
  const records = useTranslations('records');
  const problems = useTranslations('errors');
  const errorText = useErrorText();
  const format = useFormat();
  const suggestions = useRunSuggestions(day);
  const save = useAssignMany();
  /** What the person chose. Until then the suggestion counts. */
  const [chosen, setChosen] = useState<Readonly<Record<string, string>>>({});
  const [marked, setMarked] = useState<ReadonlySet<string>>(new Set());
  const [search, setSearch] = useState('');
  const [asksToDiscard, setAsksToDiscard] = useState(false);

  const suggested = new Map(suggestions.data?.items.map((item) => [item.tripId, item]));
  const refused = new Map(save.data?.refused.map(({ tripId, problem }) => [tripId, problem]));
  const sentTo = new Map(save.variables?.map(({ tripId, runId }) => [tripId, runId]));
  const now = new Date();
  const rows = trips.map((trip) => {
    const suggestion = suggested.get(trip.id);
    const wanted = chosen[trip.id] ?? suggestion?.runId ?? '';
    // A run can be closed by another person while this page is open.
    const isOpen = runs.some(({ id }) => id === wanted);
    const runId = isOpen && !suggestion?.problem ? wanted : '';
    const refusal = sentTo.get(trip.id) === runId ? refused.get(trip.id) : undefined;
    return { trip, suggestion, runId, problem: refusal ?? suggestion?.problem ?? null };
  });
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = rows.filter(({ trip }) => {
    const text = [trip.memberName, trip.levelOfService, trip.payerName, ...routeOf(trip)]
      .join(' ')
      .toLowerCase();
    return words.every((word) => text.includes(word));
  });
  const ready = rows.flatMap(({ trip, runId }) =>
    runId === '' ? [] : [{ tripId: trip.id, runId }],
  );
  // Marks outside the search stay, but only trips on the screen are changed together.
  const markedShown = shown.filter(({ trip }) => marked.has(trip.id));
  const allMarked = shown.length > 0 && markedShown.length === shown.length;

  const choose = (tripIds: readonly string[], runId: string) =>
    setChosen((before) => ({ ...before, ...Object.fromEntries(tripIds.map((id) => [id, runId])) }));
  const mark = (tripIds: readonly string[], isOn: boolean) =>
    setMarked((before) => {
      const next = new Set(before);
      tripIds.forEach((id) => (isOn ? next.add(id) : next.delete(id)));
      return next;
    });
  const submit = () =>
    save.mutate(ready.slice(0, MAX_ASSIGNED_AT_ONCE), {
      onSuccess: () => {
        setMarked(new Set());
        setSearch('');
      },
    });
  const isDirty = rows.some(
    ({ trip, suggestion, runId }) =>
      chosen[trip.id] !== undefined && runId !== (suggestion?.runId ?? ''),
  );
  const nameOf = ({ name, driverName }: BoardRun) =>
    [name, driverName ?? dispatch('noDriver')].join(' · ');

  const close = () => (isDirty ? setAsksToDiscard(true) : onClose());

  return (
    <Sheet title={t('title')} closeLabel={t('close')} onClose={close}>
      <div className="flex flex-1 flex-col gap-4 overflow-y-auto p-5">
        {suggestions.isError && <Notice tone="danger">{errorText(suggestions.error)}</Notice>}
        {save.isError && <Notice tone="danger">{errorText(save.error)}</Notice>}
        {save.isSuccess && (
          <Notice tone={refused.size > 0 ? 'danger' : 'good'}>
            {t('saved', { count: save.data.assigned })}
            {refused.size > 0 && ` ${t('refused', { count: refused.size })}`}
          </Notice>
        )}
        {trips.length === 0 ? (
          <EmptyState title={dispatch('unassigned')} text={dispatch('noUnassigned')} />
        ) : suggestions.isPending ? (
          <Skeleton rows={8} />
        ) : (
          <>
            <p className="text-muted">{t('text')}</p>
            {ready.length > MAX_ASSIGNED_AT_ONCE && (
              <p>{t('limit', { count: MAX_ASSIGNED_AT_ONCE })}</p>
            )}
            <div className="border-line bg-surface sticky -top-5 z-10 -mx-5 flex flex-col gap-2 border-b px-5 py-3">
              <Input
                type="search"
                aria-label={t('search')}
                placeholder={t('search')}
                value={search}
                onChange={({ target }) => setSearch(target.value)}
              />
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                <Checkbox
                  className="pl-3"
                  label={t('markAll', { count: markedShown.length })}
                  checked={allMarked}
                  disabled={shown.length === 0}
                  onChange={({ target }) =>
                    mark(
                      shown.map(({ trip }) => trip.id),
                      target.checked,
                    )
                  }
                />
                <div className="w-56 max-w-full">
                  <Select
                    aria-label={t('runForMarked')}
                    // Always goes back to its title, because it is a command and not a value.
                    value="title"
                    disabled={markedShown.length === 0}
                    onChange={({ target }) => {
                      choose(
                        markedShown.map(({ trip }) => trip.id),
                        target.value,
                      );
                      setMarked(new Set());
                    }}
                  >
                    <option value="title" disabled hidden>
                      {t('setRun')}
                    </option>
                    <option value="">{t('noRun')}</option>
                    {runs.map((run) => (
                      <option key={run.id} value={run.id}>
                        {nameOf(run)}
                      </option>
                    ))}
                  </Select>
                </div>
              </div>
            </div>
            {shown.length === 0 && <p className="text-muted">{t('nothingFound')}</p>}
            <ul className="border-line divide-line divide-y rounded-lg border empty:hidden">
              {shown.map(({ trip, suggestion, runId, problem }) => (
                <li key={trip.id} className="flex gap-3 p-3">
                  <input
                    type="checkbox"
                    className="accent-accent mt-1 size-4 shrink-0"
                    aria-label={t('mark', { name: trip.memberName })}
                    checked={marked.has(trip.id)}
                    onChange={({ target }) => mark([trip.id], target.checked)}
                  />
                  <div className="flex min-w-0 flex-1 flex-wrap items-start justify-between gap-x-4 gap-y-2">
                    <div className="min-w-52 flex-1">
                      <p className="font-medium">
                        <span className="tabular-nums">
                          {trip.pickupAt !== null && format.time(trip.pickupAt)}
                        </span>{' '}
                        {trip.memberName}
                        <span className="text-muted font-normal">{` · ${trip.levelOfService}`}</span>
                      </p>
                      <p className="text-muted text-xs break-words">{routeOf(trip).join(' → ')}</p>
                      {trip.appointmentAt !== null && (
                        <p className="text-muted text-xs">
                          {t('appointment', { time: format.time(trip.appointmentAt) })}
                        </p>
                      )}
                      <p className="text-muted text-xs">
                        {problem === null &&
                          (suggestion?.runId == null
                            ? runId === '' &&
                              t(
                                trip.pickupAt !== null && new Date(trip.pickupAt) <= now
                                  ? 'pickupOver'
                                  : 'noSuggestion',
                              )
                            : runId === suggestion.runId &&
                              suggestion.reason !== null &&
                              t(`reasons.${suggestion.reason}`))}
                      </p>
                      {problem !== null && (
                        <p className="text-danger text-xs">
                          {problems.has(problem as 'internal')
                            ? problems(problem as 'internal')
                            : problems('internal')}
                        </p>
                      )}
                    </div>
                    <div className="w-56 max-w-full">
                      <Select
                        aria-label={dispatch('assign', { name: trip.memberName })}
                        value={runId}
                        disabled={Boolean(suggestion?.problem)}
                        onChange={({ target }) => choose([trip.id], target.value)}
                      >
                        <option value="">{t('noRun')}</option>
                        {runs.map((run) => (
                          <option key={run.id} value={run.id}>
                            {nameOf(run)}
                          </option>
                        ))}
                      </Select>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
      <footer className="border-line flex flex-wrap items-center justify-end gap-2 border-t px-5 py-3.5">
        {asksToDiscard ? (
          <Question text={records('discardQuestion')}>
            <Button onClick={() => setAsksToDiscard(false)}>{records('keepEditing')}</Button>
            <Button variant="danger" onClick={onClose}>
              {records('discard')}
            </Button>
          </Question>
        ) : (
          <>
            <p role="status" className="mr-auto font-medium">
              {trips.length > 0 && suggestions.isSuccess && t('chosen', { count: ready.length })}
            </p>
            <Button onClick={close}>{t('close')}</Button>
            {trips.length > 0 && (
              <Button
                variant="primary"
                busy={save.isPending}
                disabled={ready.length === 0}
                onClick={submit}
              >
                {t('save', { count: Math.min(ready.length, MAX_ASSIGNED_AT_ONCE) })}
              </Button>
            )}
          </>
        )}
      </footer>
    </Sheet>
  );
}
