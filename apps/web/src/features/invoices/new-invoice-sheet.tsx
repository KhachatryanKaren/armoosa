'use client';

import { invoicePreviewQuerySchema, newInvoiceSchema } from '@armoosa/contracts';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Controller, useWatch } from 'react-hook-form';
import { Button } from '@/components/button';
import { Notice } from '@/components/feedback';
import { Field, fieldAria, Input, Textarea } from '@/components/field';
import { Sheet } from '@/components/sheet';
import { useCompany } from '@/features/auth/session';
import { ReferencePicker } from '@/features/records/reference-picker';
import { lastMonth, useFormat } from '@/lib/format';
import { useErrorText, useFieldErrorText } from '@/lib/use-error-text';
import { useZodForm } from '@/lib/use-zod-form';
import { useCreateInvoice, useInvoicePreview } from './queries';

export function NewInvoiceSheet({ onClose }: { onClose: () => void }) {
  const t = useTranslations('invoices');
  const errorText = useErrorText();
  const fieldError = useFieldErrorText();
  const format = useFormat();
  const router = useRouter();
  const { company } = useCompany();
  const create = useCreateInvoice();
  const form = useZodForm({
    schema: newInvoiceSchema,
    defaultValues: { payerId: '', ...lastMonth(format.today), termDays: 30, note: '' },
  });
  const { register, control, handleSubmit, formState, showApiProblems } = form;
  const [payerId, from, to] = useWatch({ control, name: ['payerId', 'from', 'to'] });
  const preview = useInvoicePreview(
    invoicePreviewQuerySchema.safeParse({ payerId, from, to }).data,
  );
  const problem = (name: 'payerId' | 'from' | 'to' | 'termDays' | 'note') =>
    fieldError(formState.errors[name]?.message);

  return (
    <Sheet title={t('new')} closeLabel={t('close')} onClose={onClose}>
      <form
        noValidate
        className="flex min-h-0 flex-1 flex-col"
        onSubmit={(event) =>
          void handleSubmit((input) =>
            create.mutate(input, {
              onSuccess: ({ id }) => router.push(`/${company.slug}/invoices/${id}`),
              onError: showApiProblems,
            }),
          )(event)
        }
      >
        <div className="flex flex-1 flex-col gap-5 overflow-y-auto p-5">
          {create.isError && <Notice tone="danger">{errorText(create.error)}</Notice>}
          <Field id="payerId" label={t('payer')} required error={problem('payerId')}>
            <Controller
              name="payerId"
              control={control}
              render={({ field }) => (
                <ReferencePicker
                  {...fieldAria('payerId', problem('payerId'))}
                  kind="payers"
                  value={field.value}
                  savedName=""
                  required
                  onChange={field.onChange}
                />
              )}
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field id="from" label={t('from')} required error={problem('from')}>
              <Input type="date" {...fieldAria('from', problem('from'))} {...register('from')} />
            </Field>
            <Field id="to" label={t('to')} required error={problem('to')}>
              <Input type="date" {...fieldAria('to', problem('to'))} {...register('to')} />
            </Field>
            <Field id="termDays" label={t('termDays')} required error={problem('termDays')}>
              <Input
                type="number"
                {...fieldAria('termDays', problem('termDays'))}
                {...register('termDays', { valueAsNumber: true })}
              />
            </Field>
          </div>
          <Field id="note" label={t('note')} hint={t('noteHint')} error={problem('note')}>
            <Textarea
              {...fieldAria('note', problem('note'), t('noteHint'))}
              {...register('note')}
            />
          </Field>
          {preview.isError && <Notice tone="danger">{errorText(preview.error)}</Notice>}
          {preview.data !== undefined && (
            <>
              <Notice tone={preview.data.trips > 0 ? 'good' : 'neutral'}>
                {t('preview', {
                  count: preview.data.trips,
                  amount: format.money(preview.data.total),
                })}
              </Notice>
              {preview.data.notReady > 0 && (
                <Notice tone="warning">
                  {t('notReady', { count: preview.data.notReady })}{' '}
                  <Link href={`/${company.slug}/charges`} className="font-medium underline">
                    {t('toCharges')}
                  </Link>
                </Notice>
              )}
            </>
          )}
        </div>
        <footer className="border-line flex justify-end gap-2 border-t px-5 py-3.5">
          <Button onClick={onClose}>{t('close')}</Button>
          <Button
            type="submit"
            variant="primary"
            busy={create.isPending}
            disabled={preview.data?.trips === 0}
          >
            {t('createDraft')}
          </Button>
        </footer>
      </form>
    </Sheet>
  );
}
