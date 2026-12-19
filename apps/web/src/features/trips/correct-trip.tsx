'use client';

import type { Trip } from '@armoosa/contracts';
import { correctedStatuses } from '@armoosa/domain';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/button';
import { Notice } from '@/components/feedback';
import { Field, fieldAria, Input, Select } from '@/components/field';
import { ReferencePicker } from '@/features/records/reference-picker';
import { ApiError } from '@/lib/api-client';
import { useErrorText, useFieldErrorText } from '@/lib/use-error-text';
import { useCorrectTrip } from './queries';

/** Changes how a finished trip ended. */
export function CorrectTrip({ trip, onDone }: { trip: Trip; onDone: () => void }) {
  const t = useTranslations('trips');
  const errorText = useErrorText();
  const fieldError = useFieldErrorText();
  const correct = useCorrectTrip(trip.id);
  const choices = correctedStatuses(trip.status);
  const [to, setTo] = useState<string>(choices[0] ?? '');
  const [noShowReasonId, setNoShowReasonId] = useState('');
  const [reason, setReason] = useState('');

  const fields = correct.error instanceof ApiError ? correct.error.fields : {};
  const reasonProblem = fieldError(fields.reason);
  const noShowProblem = fieldError(fields.noShowReasonId);

  return (
    <form
      noValidate
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        correct.mutate({ from: trip.status, to, noShowReasonId, reason }, { onSuccess: onDone });
      }}
    >
      <p className="text-muted">{t('correct.text')}</p>
      {correct.isError && reasonProblem === undefined && noShowProblem === undefined && (
        <Notice tone="danger">{errorText(correct.error)}</Notice>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id="correct-to" label={t('correct.to')} required>
          <Select id="correct-to" value={to} onChange={(event) => setTo(event.target.value)}>
            {choices.map((status) => (
              <option key={status} value={status}>
                {t(`status.${status}`)}
              </option>
            ))}
          </Select>
        </Field>
        {to === 'NO_SHOW' && (
          <Field id="correct-no-show" label={t('reason')} required error={noShowProblem}>
            <ReferencePicker
              {...fieldAria('correct-no-show', noShowProblem)}
              kind="noShowReasons"
              value={noShowReasonId}
              savedName=""
              required
              onChange={setNoShowReasonId}
            />
          </Field>
        )}
        <Field
          id="correct-reason"
          label={t('correct.why')}
          required
          error={reasonProblem}
          className="sm:col-span-2"
        >
          <Input
            maxLength={300}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            {...fieldAria('correct-reason', reasonProblem)}
          />
        </Field>
      </div>
      <div className="flex justify-end gap-2">
        <Button onClick={onDone}>{t('back')}</Button>
        <Button type="submit" variant="primary" busy={correct.isPending}>
          {t('correct.save')}
        </Button>
      </div>
    </form>
  );
}
