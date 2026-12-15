'use client';

import { createdPlannedSchema, USUAL_DAYS_AHEAD, type RecordKind } from '@armoosa/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CalendarPlus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/button';
import { Notice } from '@/components/feedback';
import { Field, fieldAria, Input } from '@/components/field';
import { Sheet } from '@/components/sheet';
import { useCompany } from '@/features/auth/session';
import { useRecordText } from '@/features/records/use-record-text';
import { api, ApiError } from '@/lib/api-client';
import { addDays, useFormat } from '@/lib/format';
import { useErrorText, useFieldErrorText } from '@/lib/use-error-text';

/** What each kind of repeating plan creates. */
const CREATES = { standingOrders: 'trips', runSchedules: 'runs' } as const;
type PlanKind = keyof typeof CREATES;

export const isPlanKind = (kind: RecordKind): kind is PlanKind => Object.hasOwn(CREATES, kind);

/** Button of a repeating plan that creates its trips or runs. */
export function CreatePlanned({ kind }: { kind: PlanKind }) {
  const t = useTranslations('schedules');
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <CalendarPlus aria-hidden className="size-4" />
        {t(`${kind}.open`)}
      </Button>
      {open && <CreateSheet kind={kind} onClose={() => setOpen(false)} />}
    </>
  );
}

function CreateSheet({ kind, onClose }: { kind: PlanKind; onClose: () => void }) {
  const t = useTranslations('schedules');
  const text = useRecordText();
  const errorText = useErrorText();
  const fieldError = useFieldErrorText();
  const format = useFormat();
  const { path } = useCompany();
  const client = useQueryClient();
  const [until, setUntil] = useState(addDays(format.today, USUAL_DAYS_AHEAD));
  const create = useMutation({
    mutationFn: () =>
      api.submit('POST', path(`schedules/${CREATES[kind]}`), { until }, createdPlannedSchema),
    // New trips and runs are shown on several pages.
    onSuccess: () => client.invalidateQueries(),
  });

  const fields = create.error instanceof ApiError ? create.error.fields : {};
  const problem = fieldError(fields.until);
  const { created, skipped } = create.data ?? { created: 0, skipped: [] };

  return (
    <Sheet title={t(`${kind}.title`)} closeLabel={t('close')} onClose={onClose}>
      <form
        noValidate
        className="flex min-h-0 flex-1 flex-col"
        onSubmit={(event) => {
          event.preventDefault();
          create.mutate();
        }}
      >
        <div className="flex flex-1 flex-col gap-5 overflow-y-auto p-5">
          <p>{t(`${kind}.text`)}</p>
          <Field
            id="until"
            label={text.field('until')}
            required
            hint={t('untilHint')}
            error={problem}
            className="max-w-52"
          >
            <Input
              type="date"
              value={until}
              onChange={(event) => {
                setUntil(event.target.value);
                create.reset();
              }}
              {...fieldAria('until', problem, t('untilHint'))}
            />
          </Field>
          {create.isError && problem === undefined && (
            <Notice tone="danger">{errorText(create.error)}</Notice>
          )}
          {create.isSuccess && (
            <div role="status" className="flex flex-col gap-3">
              <p className="font-semibold">{t(`${kind}.result`, { count: created })}</p>
              {skipped.length > 0 && (
                <section>
                  <h3 className="mb-1 font-semibold">{t('skipped')}</h3>
                  <ul className="flex flex-col gap-1">
                    {skipped.map(({ name, day, reason }, index) => (
                      <li key={index}>
                        {t(`reasons.${reason}`, { name, day: day === null ? '' : format.day(day) })}
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </div>
          )}
        </div>
        <footer className="border-line flex justify-end gap-2 border-t px-5 py-3.5">
          <Button onClick={onClose}>{t('close')}</Button>
          {!create.isSuccess && (
            <Button type="submit" variant="primary" busy={create.isPending}>
              {t(`${kind}.open`)}
            </Button>
          )}
        </footer>
      </form>
    </Sheet>
  );
}
