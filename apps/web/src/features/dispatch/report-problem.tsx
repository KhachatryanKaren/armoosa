'use client';

import type { BoardRun } from '@armoosa/contracts';
import { isFinished, PROBLEM_TYPES, type ProblemType } from '@armoosa/domain';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/button';
import { classes } from '@/components/classes';
import { Notice } from '@/components/feedback';
import { Checkbox, Field, fieldAria, Select, Textarea } from '@/components/field';
import { Sheet } from '@/components/sheet';
import { useCompany } from '@/features/auth/session';
import { useRecordText } from '@/features/records/use-record-text';
import { TripStatusBadge } from '@/features/trips/trip-status';
import { api } from '@/lib/api-client';
import { useFormat } from '@/lib/format';
import { useErrorText } from '@/lib/use-error-text';

/** Reports a problem on a run and shows which trips it touches. */
export function ReportProblem({ run, onClose }: { run: BoardRun; onClose: () => void }) {
  const t = useTranslations('problems');
  const text = useRecordText();
  const errorText = useErrorText();
  const format = useFormat();
  const { path } = useCompany();
  const client = useQueryClient();
  const [type, setType] = useState<ProblemType | null>(null);
  const [tripId, setTripId] = useState('');
  const [note, setNote] = useState('');
  const [releaseTrips, setReleaseTrips] = useState(false);
  const report = useMutation({
    mutationFn: (chosen: ProblemType) =>
      api.send('POST', path(`runs/${run.id}/problems`), {
        type: chosen,
        tripId,
        // In a hurry the type alone says enough.
        description: note.trim() === '' ? text.choice(chosen) : note,
        releaseTrips,
      }),
    onSuccess: async () => {
      onClose();
      // It is also shown in the overview and in the incidents.
      await client.invalidateQueries();
    },
  });

  const open = run.trips.filter(({ status }) => !isFinished(status));
  const waiting = open.filter(({ status }) => status === 'ASSIGNED').length;

  return (
    <Sheet title={t('title', { name: run.name })} closeLabel={t('close')} onClose={onClose}>
      <form
        noValidate
        className="flex min-h-0 flex-1 flex-col"
        onSubmit={(event) => {
          event.preventDefault();
          if (type !== null) {
            report.mutate(type);
          }
        }}
      >
        <div className="flex flex-1 flex-col gap-5 overflow-y-auto p-5">
          {report.isError && <Notice tone="danger">{errorText(report.error)}</Notice>}
          <fieldset>
            <legend className="mb-2 font-medium">{t('type')}</legend>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {PROBLEM_TYPES.map((option) => (
                <label
                  key={option}
                  className={classes(
                    'flex min-h-11 items-center gap-2.5 rounded-md border px-3 py-2',
                    option === type ? 'border-accent bg-accent-soft font-medium' : 'border-line',
                  )}
                >
                  <input
                    type="radio"
                    name="type"
                    className="accent-accent size-4 shrink-0"
                    checked={option === type}
                    onChange={() => setType(option)}
                  />
                  {text.choice(option)}
                </label>
              ))}
            </div>
          </fieldset>
          <Field id="note" label={t('note')} hint={t('noteHint')}>
            <Textarea
              maxLength={1000}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              {...fieldAria('note', undefined, t('noteHint'))}
            />
          </Field>
          {run.trips.length > 0 && (
            <Field id="tripId" label={t('about')}>
              <Select
                id="tripId"
                value={tripId}
                onChange={(event) => setTripId(event.target.value)}
              >
                <option value="">{t('wholeRun')}</option>
                {run.trips.map(({ id, memberName, pickupAt }) => (
                  <option key={id} value={id}>
                    {[memberName, ...(pickupAt === null ? [] : [format.time(pickupAt)])].join(', ')}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          <section className="flex flex-col gap-2">
            <h3 className="font-semibold">{t('affected', { count: open.length })}</h3>
            {open.length > 0 && (
              <ul className="border-line divide-line divide-y rounded-lg border">
                {open.map(({ id, memberName, pickupAt, status }) => (
                  <li key={id} className="flex items-center gap-3 px-4 py-2.5">
                    <span className="w-20 shrink-0 tabular-nums">
                      {pickupAt === null ? '–' : format.time(pickupAt)}
                    </span>
                    <span className="min-w-0 flex-1 break-words">{memberName}</span>
                    <TripStatusBadge status={status} />
                  </li>
                ))}
              </ul>
            )}
            {waiting > 0 && (
              <Checkbox
                label={t('release', { count: waiting })}
                checked={releaseTrips}
                onChange={({ target }) => setReleaseTrips(target.checked)}
              />
            )}
          </section>
        </div>
        <footer className="border-line flex justify-end gap-2 border-t px-5 py-3.5">
          <Button onClick={onClose}>{t('cancel')}</Button>
          <Button type="submit" variant="danger" busy={report.isPending} disabled={type === null}>
            {t('open')}
          </Button>
        </footer>
      </form>
    </Sheet>
  );
}
