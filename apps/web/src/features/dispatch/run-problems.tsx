'use client';

import type { BoardRun, Problem } from '@armoosa/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/button';
import { Notice, type Tone } from '@/components/feedback';
import { Field, fieldAria, Input } from '@/components/field';
import { useCompany } from '@/features/auth/session';
import { useRecordText } from '@/features/records/use-record-text';
import { api, ApiError } from '@/lib/api-client';
import { useFormat } from '@/lib/format';
import { useErrorText, useFieldErrorText } from '@/lib/use-error-text';

export const toneOf = (severity: string): Tone =>
  severity === 'HIGH' || severity === 'CRITICAL' ? 'danger' : 'warning';

/** Open problems of a run. They stay until somebody writes what was done. */
export function RunProblems({ run }: { run: BoardRun }) {
  return (
    run.problems.length > 0 && (
      <ul className="my-1 flex flex-col gap-2">
        {run.problems.map((problem) => (
          <li key={problem.id}>
            <OpenProblem
              problem={problem}
              passenger={run.trips.find(({ id }) => id === problem.tripId)?.memberName}
            />
          </li>
        ))}
      </ul>
    )
  );
}

interface OpenProblemProps {
  readonly problem: Problem;
  readonly passenger: string | undefined;
}

function OpenProblem({ problem, passenger }: OpenProblemProps) {
  const t = useTranslations('problems');
  const text = useRecordText();
  const errorText = useErrorText();
  const fieldError = useFieldErrorText();
  const format = useFormat();
  const { can, path } = useCompany();
  const client = useQueryClient();
  const [resolving, setResolving] = useState(false);
  const [actionTaken, setActionTaken] = useState('');
  const resolve = useMutation({
    mutationFn: () => api.send('POST', path(`problems/${problem.id}/resolve`), { actionTaken }),
    // Also after an error: another person may have resolved it.
    onSettled: () => client.invalidateQueries(),
  });

  const { id, type, severity, description, reportedAt } = problem;
  const title = text.choice(type);
  const inputId = `resolve-${id}`;
  const error = fieldError(
    resolve.error instanceof ApiError ? resolve.error.fields.actionTaken : undefined,
  );

  return (
    <Notice tone={toneOf(severity)}>
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-44 flex-1">
          <p className="font-semibold">{title}</p>
          {description !== title && <p className="text-ink break-words">{description}</p>}
          <p className="text-muted">
            {[format.moment(reportedAt), ...(passenger === undefined ? [] : [passenger])].join(
              ' · ',
            )}
          </p>
        </div>
        {can('dispatch:edit') && !resolving && (
          <Button onClick={() => setResolving(true)}>{t('resolve')}</Button>
        )}
      </div>
      {resolving && (
        <form
          noValidate
          className="text-ink mt-3 flex flex-col gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            resolve.mutate();
          }}
        >
          <Field id={inputId} label={t('actionTaken')} required error={error}>
            <Input
              autoFocus
              maxLength={1000}
              value={actionTaken}
              onChange={(event) => setActionTaken(event.target.value)}
              {...fieldAria(inputId, error)}
            />
          </Field>
          {resolve.isError && error === undefined && <p>{errorText(resolve.error)}</p>}
          <div className="flex justify-end gap-2">
            <Button onClick={() => setResolving(false)}>{t('cancel')}</Button>
            <Button type="submit" variant="primary" busy={resolve.isPending}>
              {t('resolve')}
            </Button>
          </div>
        </form>
      )}
    </Notice>
  );
}
