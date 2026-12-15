'use client';

import { cancelledPlannedSchema } from '@armoosa/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/button';
import { Notice } from '@/components/feedback';
import { Field, fieldAria, Input } from '@/components/field';
import { useCompany } from '@/features/auth/session';
import { useRecordText } from '@/features/records/use-record-text';
import { api, ApiError } from '@/lib/api-client';
import { useFormat } from '@/lib/format';
import { useErrorText, useFieldErrorText } from '@/lib/use-error-text';

/** Cancels the planned trips of one standing order in a period. */
export function CancelPlanned({ orderId, onBack }: { orderId: string; onBack: () => void }) {
  const t = useTranslations('schedules.cancelTrips');
  const text = useRecordText();
  const errorText = useErrorText();
  const fieldError = useFieldErrorText();
  const format = useFormat();
  const { path } = useCompany();
  const client = useQueryClient();
  const [from, setFrom] = useState(format.today);
  const [until, setUntil] = useState('');
  const [note, setNote] = useState('');
  const cancel = useMutation({
    mutationFn: () =>
      api.submit(
        'POST',
        path(`schedules/orders/${orderId}/cancel`),
        { from, until: until === '' ? null : until, note },
        cancelledPlannedSchema,
      ),
    onSuccess: () =>
      client.invalidateQueries({ predicate: ({ queryKey }) => queryKey[1] !== 'one' }),
  });

  const fields = cancel.error instanceof ApiError ? cancel.error.fields : {};
  const fromProblem = fieldError(fields.from);
  const untilProblem = fieldError(fields.until);

  return (
    <form
      noValidate
      className="flex min-h-0 flex-1 flex-col"
      onSubmit={(event) => {
        event.preventDefault();
        cancel.mutate();
      }}
    >
      <div className="flex flex-1 flex-col gap-5 overflow-y-auto p-5">
        <h3 className="font-semibold">{t('title')}</h3>
        <p className="text-muted">{t('text')}</p>
        {cancel.isError && fromProblem === undefined && untilProblem === undefined && (
          <Notice tone="danger">{errorText(cancel.error)}</Notice>
        )}
        {cancel.isSuccess ? (
          <p role="status" className="font-semibold">
            {t('result', { count: cancel.data.cancelled })}
          </p>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="cancel-from" label={t('from')} required error={fromProblem}>
              <Input
                type="date"
                value={from}
                onChange={(event) => setFrom(event.target.value)}
                {...fieldAria('cancel-from', fromProblem)}
              />
            </Field>
            <Field
              id="cancel-until"
              label={text.field('until')}
              hint={t('untilHint')}
              error={untilProblem}
            >
              <Input
                type="date"
                value={until}
                onChange={(event) => setUntil(event.target.value)}
                {...fieldAria('cancel-until', untilProblem, t('untilHint'))}
              />
            </Field>
            <Field id="cancel-note" label={t('note')} className="sm:col-span-2">
              <Input
                id="cancel-note"
                maxLength={300}
                value={note}
                onChange={(event) => setNote(event.target.value)}
              />
            </Field>
          </div>
        )}
      </div>
      <footer className="border-line flex justify-end gap-2 border-t px-5 py-3.5">
        <Button onClick={onBack}>{t('back')}</Button>
        {!cancel.isSuccess && (
          <Button type="submit" variant="danger" busy={cancel.isPending}>
            {t('confirm')}
          </Button>
        )}
      </footer>
    </form>
  );
}
