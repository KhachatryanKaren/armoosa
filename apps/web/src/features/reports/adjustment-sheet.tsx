'use client';

import { newAdjustmentSchema, type Adjustable } from '@armoosa/contracts';
import type { AdjustableReport, Figure } from '@armoosa/domain';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/button';
import { Notice, Skeleton } from '@/components/feedback';
import { Field, fieldAria, Input, Select, Textarea } from '@/components/field';
import { Sheet } from '@/components/sheet';
import { toDecimal, useFormat } from '@/lib/format';
import { useErrorText, useFieldErrorText } from '@/lib/use-error-text';
import { useZodForm } from '@/lib/use-zod-form';
import { useAdjustable, useAdjustmentStep } from './queries';

interface AdjustmentSheetProps {
  readonly report: AdjustableReport;
  readonly targetId: string;
  /** The number of the trip or the name of the run. */
  readonly name: string;
  readonly onClose: () => void;
}

function useFigureText() {
  const format = useFormat();
  return (figure: Figure, value: string | null) => {
    if (value === null) {
      return '–';
    }
    return figure === 'revenue' ? format.money(value) : format.decimal(value);
  };
}

export function AdjustmentSheet({ report, targetId, name, onClose }: AdjustmentSheetProps) {
  const t = useTranslations('reports.adjust');
  const errorText = useErrorText();
  const figures = useAdjustable(report, targetId);
  const free = figures.data?.filter(({ adjustment }) => adjustment === null) ?? [];
  return (
    <Sheet title={t(`title.${report}`, { name })} closeLabel={t('close')} onClose={onClose}>
      <div className="flex flex-1 flex-col gap-6 overflow-y-auto p-5">
        <p className="text-muted">{t('text')}</p>
        {figures.isPending && <Skeleton />}
        {figures.isError && <Notice tone="danger">{errorText(figures.error)}</Notice>}
        {figures.data?.map(
          ({ figure, calculated, adjustment }) =>
            adjustment !== null && (
              <SavedAdjustment
                key={adjustment.id}
                figure={figure}
                calculated={calculated}
                adjustment={adjustment}
              />
            ),
        )}
        {free.length > 0 && (
          <NewAdjustment
            // Starts again without the figure that was just saved.
            key={free.map(({ figure }) => figure).join()}
            report={report}
            targetId={targetId}
            figures={free}
          />
        )}
      </div>
    </Sheet>
  );
}

interface SavedAdjustmentProps {
  readonly figure: Figure;
  readonly calculated: string | null;
  readonly adjustment: NonNullable<Adjustable[number]['adjustment']>;
}

function SavedAdjustment({ figure, calculated, adjustment }: SavedAdjustmentProps) {
  const t = useTranslations('reports.adjust');
  const figures = useTranslations('reports.figures');
  const errorText = useErrorText();
  const format = useFormat();
  const show = useFigureText();
  const step = useAdjustmentStep();
  const [reason, setReason] = useState<string | null>(null);
  const id = `reverse-${figure}`;

  return (
    <section className="border-line flex flex-col gap-3 rounded-lg border p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="font-semibold">{figures(figure)}</h3>
          <p className="tabular-nums">
            {t('change', { from: show(figure, calculated), to: show(figure, adjustment.value) })}
          </p>
          <p className="mt-1">{adjustment.reason}</p>
          <p className="text-muted text-xs">
            {t('saved', { name: adjustment.savedBy, time: format.moment(adjustment.savedAt) })}
          </p>
        </div>
        {reason === null && <Button onClick={() => setReason('')}>{t('reverse')}</Button>}
      </div>
      {reason !== null && (
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            step.mutate({ rest: `/${adjustment.id}/reverse`, body: { reason } });
          }}
        >
          <Field id={id} label={t('reverseReason')} required className="min-w-52 flex-1">
            <Input
              id={id}
              autoFocus
              maxLength={300}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
          </Field>
          <Button onClick={() => setReason(null)}>{t('close')}</Button>
          <Button
            type="submit"
            variant="danger"
            busy={step.isPending}
            disabled={reason.trim() === ''}
          >
            {t('reverse')}
          </Button>
        </form>
      )}
      {step.isError && <Notice tone="danger">{errorText(step.error)}</Notice>}
    </section>
  );
}

interface NewAdjustmentProps {
  readonly report: AdjustableReport;
  readonly targetId: string;
  readonly figures: Adjustable;
}

function NewAdjustment({ report, targetId, figures }: NewAdjustmentProps) {
  const t = useTranslations('reports.adjust');
  const names = useTranslations('reports.figures');
  const errorText = useErrorText();
  const fieldError = useFieldErrorText();
  const show = useFigureText();
  const step = useAdjustmentStep();
  const { register, handleSubmit, formState, watch, showApiProblems } = useZodForm({
    schema: newAdjustmentSchema,
    defaultValues: {
      report,
      targetId,
      figure: figures[0]?.figure ?? 'loadedMiles',
      value: '',
      reason: '',
    },
    prepare: (values) => ({
      ...values,
      value: values.value.trim() === '' ? '' : toDecimal(values.value),
    }),
  });
  const chosen = figures.find(({ figure }) => figure === watch('figure'));
  const problem = (name: 'figure' | 'value' | 'reason') =>
    fieldError(formState.errors[name]?.message);
  const hint = chosen && t('calculated', { value: show(chosen.figure, chosen.calculated) });

  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) =>
        void handleSubmit((body) => step.mutate({ body }, { onError: showApiProblems }))(event)
      }
    >
      {step.isError && <Notice tone="danger">{errorText(step.error)}</Notice>}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="figure" label={t('figure')} error={problem('figure')}>
          <Select {...fieldAria('figure', problem('figure'))} {...register('figure')}>
            {figures.map(({ figure }) => (
              <option key={figure} value={figure}>
                {names(figure)}
              </option>
            ))}
          </Select>
        </Field>
        <Field id="value" label={t('value')} required hint={hint} error={problem('value')}>
          <Input
            inputMode="decimal"
            autoComplete="off"
            {...fieldAria('value', problem('value'), hint)}
            {...register('value')}
          />
        </Field>
      </div>
      <Field id="reason" label={t('reason')} required error={problem('reason')}>
        <Textarea rows={2} {...fieldAria('reason', problem('reason'))} {...register('reason')} />
      </Field>
      <Button type="submit" variant="primary" className="self-end" busy={step.isPending}>
        {t('save')}
      </Button>
    </form>
  );
}
