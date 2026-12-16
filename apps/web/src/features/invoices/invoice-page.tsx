'use client';

import { newPaymentSchema, type OpenedInvoice } from '@armoosa/contracts';
import { PAYMENT_METHODS } from '@armoosa/domain';
import { ArrowLeft, Download, Printer } from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Button } from '@/components/button';
import { classes } from '@/components/classes';
import { EmptyState, Notice, Skeleton } from '@/components/feedback';
import { Field, fieldAria, Input, Select } from '@/components/field';
import { Panel } from '@/components/layout';
import { Question } from '@/components/question';
import { Sheet } from '@/components/sheet';
import { useCompany } from '@/features/auth/session';
import { toDecimal, useFormat } from '@/lib/format';
import { useErrorText, useFieldErrorText } from '@/lib/use-error-text';
import { useZodForm } from '@/lib/use-zod-form';
import { InvoicePaper } from './invoice-paper';
import { useInvoiceStep, useOpenedInvoice } from './queries';
import { useInvoiceExport } from './use-invoice-export';

export function InvoicePage({ id }: { id: string }) {
  const t = useTranslations('invoices');
  const records = useTranslations('records');
  const errorText = useErrorText();
  const { can, company } = useCompany();
  const opened = useOpenedInvoice(id);
  const number = opened.data?.invoice.number;

  // The browser offers the title of the page as the name of the PDF.
  useEffect(() => {
    if (number == null) {
      return;
    }
    const before = document.title;
    document.title = number;
    return () => {
      document.title = before;
    };
  }, [number]);

  if (!can('invoices:view')) {
    return <EmptyState title={records('noAccessTitle')} text={records('noAccessText')} />;
  }
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-5 p-4 md:p-8 print:max-w-none print:p-0">
      <Link
        href={`/${company.slug}/invoices`}
        className="text-muted hover:text-ink flex items-center gap-1.5 self-start font-medium print:hidden"
      >
        <ArrowLeft aria-hidden className="size-4" />
        {t('title')}
      </Link>
      {opened.isError && <Notice tone="danger">{errorText(opened.error)}</Notice>}
      {opened.isPending && <Skeleton rows={10} />}
      {opened.data !== undefined && <SavedInvoice opened={opened.data} />}
    </div>
  );
}

type Asked = 'issue' | 'delete' | 'void' | 'payment' | null;

function SavedInvoice({ opened }: { opened: OpenedInvoice }) {
  const t = useTranslations('invoices');
  const errorText = useErrorText();
  const format = useFormat();
  const router = useRouter();
  const { can, company } = useCompany();
  const { invoice, document } = opened;
  const step = useInvoiceStep(invoice.id);
  const exported = useInvoiceExport(opened);
  const [asked, setAsked] = useState<Asked>(null);

  const mayEdit = can('invoices:edit');
  const isDraft = invoice.state === 'DRAFT';
  const isUnpaid = invoice.state === 'OPEN' || invoice.state === 'OVERDUE';
  const needsCheck = document.items.filter(({ isOutdated }) => isOutdated).length;
  const done = { onSuccess: () => setAsked(null) };
  const ask = (next: Asked) => {
    step.reset();
    setAsked(next);
  };

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <h1 className="text-2xl font-semibold tracking-tight">
          {invoice.number ?? t('draftTitle')}
        </h1>
        <div className="flex flex-wrap gap-2">
          {mayEdit && isDraft && <Button onClick={() => ask('delete')}>{t('deleteDraft')}</Button>}
          {mayEdit && isUnpaid && Number(invoice.paid) === 0 && (
            <Button onClick={() => ask('void')}>{t('void')}</Button>
          )}
          <Button
            busy={exported.isPending}
            disabled={document.items.length === 0}
            onClick={() => exported.mutate()}
          >
            <Download aria-hidden className="size-4" />
            {t('excel.save')}
          </Button>
          <Button onClick={() => window.print()}>
            <Printer aria-hidden className="size-4" />
            {t('print')}
          </Button>
          {mayEdit && isDraft && (
            <Button
              variant="primary"
              disabled={needsCheck > 0 || invoice.trips === 0}
              onClick={() => ask('issue')}
            >
              {t('issue')}
            </Button>
          )}
          {mayEdit && isUnpaid && (
            <Button variant="primary" onClick={() => ask('payment')}>
              {t('addPayment')}
            </Button>
          )}
        </div>
      </div>
      <div className="flex flex-col gap-3 empty:hidden print:hidden">
        {asked === 'issue' && (
          <Panel className="p-4">
            <Question
              text={t('issueQuestion', { amount: format.money(invoice.total, opened.currency) })}
            >
              <Button onClick={() => setAsked(null)}>{t('close')}</Button>
              <Button
                variant="primary"
                busy={step.isPending}
                onClick={() =>
                  step.mutate({ rest: '/issue', body: { expectedTotal: invoice.total } }, done)
                }
              >
                {t('issueYes')}
              </Button>
            </Question>
          </Panel>
        )}
        {asked === 'delete' && (
          <Panel className="p-4">
            <Question text={t('deleteQuestion')}>
              <Button onClick={() => setAsked(null)}>{t('close')}</Button>
              <Button
                variant="danger"
                busy={step.isPending}
                onClick={() =>
                  step.mutate(
                    { method: 'DELETE' },
                    { onSuccess: () => router.replace(`/${company.slug}/invoices`) },
                  )
                }
              >
                {t('deleteDraft')}
              </Button>
            </Question>
          </Panel>
        )}
        {asked === 'void' && (
          <Panel className="p-4">
            <ReasonForm
              label={t('voidQuestion')}
              action={t('void')}
              busy={step.isPending}
              onClose={() => setAsked(null)}
              onSave={(reason) => step.mutate({ rest: '/void', body: { reason } }, done)}
            />
          </Panel>
        )}
        {step.isError && asked !== 'payment' && (
          <Notice tone="danger">{errorText(step.error)}</Notice>
        )}
        {exported.isError && <Notice tone="danger">{errorText(exported.error)}</Notice>}
        {needsCheck > 0 && <Notice tone="warning">{t('needsCheck', { count: needsCheck })}</Notice>}
        {isDraft && document.company.address === null && can('settings:edit') && (
          <Notice tone="warning">
            {t('noAddress')}{' '}
            <Link href={`/${company.slug}/settings`} className="font-medium underline">
              {t('toSettings')}
            </Link>
          </Notice>
        )}
        {opened.voidReason !== null && (
          <Notice tone="warning">{t('voidBecause', { reason: opened.voidReason })}</Notice>
        )}
      </div>
      {opened.payments.length > 0 && (
        <Payments opened={opened} mayCancel={mayEdit && invoice.state !== 'VOID'} />
      )}
      <InvoicePaper
        opened={opened}
        busy={step.isPending}
        {...(mayEdit &&
          isDraft && {
            onRemove: (tripId) => {
              ask(null);
              step.mutate({ method: 'DELETE', rest: `/trips/${tripId}` });
            },
          })}
      />
      {asked === 'payment' && <PaymentSheet opened={opened} onClose={() => setAsked(null)} />}
    </>
  );
}

interface ReasonFormProps {
  readonly label: string;
  readonly action: string;
  readonly busy: boolean;
  readonly onClose: () => void;
  readonly onSave: (reason: string) => void;
}

function ReasonForm({ label, action, busy, onClose, onSave }: ReasonFormProps) {
  const t = useTranslations('invoices');
  const [reason, setReason] = useState('');
  return (
    <form
      className="flex flex-wrap items-end justify-end gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        onSave(reason);
      }}
    >
      <Field id="reason" label={label} required className="min-w-60 flex-1">
        <Input
          id="reason"
          autoFocus
          maxLength={300}
          placeholder={t('reason')}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
        />
      </Field>
      <Button onClick={onClose}>{t('close')}</Button>
      <Button type="submit" variant="danger" busy={busy} disabled={reason.trim() === ''}>
        {action}
      </Button>
    </form>
  );
}

function Payments({ opened, mayCancel }: { opened: OpenedInvoice; mayCancel: boolean }) {
  const t = useTranslations('invoices');
  const errorText = useErrorText();
  const format = useFormat();
  const step = useInvoiceStep(opened.invoice.id);
  const [cancelling, setCancelling] = useState<string | null>(null);

  return (
    <Panel className="p-4 print:hidden">
      <h2 className="font-semibold">{t('payments')}</h2>
      {mayCancel && Number(opened.invoice.paid) > 0 && (
        <p className="text-muted mt-1 text-xs">{t('paymentsHint')}</p>
      )}
      <ul className="mt-2">
        {opened.payments.map((payment) => {
          const isCancelled = payment.cancelReason !== null;
          return (
            <li key={payment.id} className="border-line border-t py-2.5 first:border-t-0">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                <span
                  className={classes(
                    'min-w-24 font-medium tabular-nums',
                    isCancelled && 'text-muted line-through',
                  )}
                >
                  {format.money(payment.amount, opened.currency)}
                </span>
                <span>{format.day(payment.paidOn)}</span>
                <span className="text-muted mr-auto">
                  {[t(`methods.${payment.method}`), payment.reference, payment.savedBy]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
                {mayCancel && !isCancelled && cancelling !== payment.id && (
                  <Button
                    variant="quiet"
                    onClick={() => {
                      step.reset();
                      setCancelling(payment.id);
                    }}
                  >
                    {t('cancelPayment')}
                  </Button>
                )}
              </div>
              {isCancelled && (
                <p className="text-muted text-xs">
                  {t('cancelledBecause', { reason: payment.cancelReason ?? '' })}
                </p>
              )}
              {cancelling === payment.id && (
                <div className="mt-2 flex flex-col gap-2">
                  <ReasonForm
                    label={t('cancelQuestion')}
                    action={t('cancelPayment')}
                    busy={step.isPending}
                    onClose={() => setCancelling(null)}
                    onSave={(reason) =>
                      step.mutate(
                        { rest: `/payments/${payment.id}/cancel`, body: { reason } },
                        { onSuccess: () => setCancelling(null) },
                      )
                    }
                  />
                  {step.isError && <Notice tone="danger">{errorText(step.error)}</Notice>}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

function PaymentSheet({ opened, onClose }: { opened: OpenedInvoice; onClose: () => void }) {
  const t = useTranslations('invoices');
  const errorText = useErrorText();
  const fieldError = useFieldErrorText();
  const format = useFormat();
  const { invoice, currency } = opened;
  const step = useInvoiceStep(invoice.id);
  const { register, handleSubmit, formState, showApiProblems } = useZodForm({
    schema: newPaymentSchema,
    defaultValues: {
      amount: invoice.balance,
      paidOn: format.today,
      method: 'CHECK',
      reference: '',
    },
    prepare: (values) => ({ ...values, amount: toDecimal(values.amount) }),
  });
  const problem = (name: 'amount' | 'paidOn' | 'method' | 'reference') =>
    fieldError(formState.errors[name]?.message);

  return (
    <Sheet title={t('addPayment')} closeLabel={t('close')} onClose={onClose}>
      <form
        noValidate
        className="flex min-h-0 flex-1 flex-col"
        onSubmit={(event) =>
          void handleSubmit((body) =>
            step.mutate(
              { rest: '/payments', body },
              { onSuccess: onClose, onError: showApiProblems },
            ),
          )(event)
        }
      >
        <div className="flex flex-1 flex-col gap-5 overflow-y-auto p-5">
          {step.isError && <Notice tone="danger">{errorText(step.error)}</Notice>}
          <p>{t('balanceOf', { amount: format.money(invoice.balance, currency) })}</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="amount" label={t('amount')} required error={problem('amount')}>
              <Input
                inputMode="decimal"
                autoComplete="off"
                {...fieldAria('amount', problem('amount'))}
                {...register('amount')}
              />
            </Field>
            <Field id="paidOn" label={t('paidOn')} required error={problem('paidOn')}>
              <Input
                type="date"
                {...fieldAria('paidOn', problem('paidOn'))}
                {...register('paidOn')}
              />
            </Field>
            <Field id="method" label={t('method')} error={problem('method')}>
              <Select {...fieldAria('method', problem('method'))} {...register('method')}>
                {PAYMENT_METHODS.map((name) => (
                  <option key={name} value={name}>
                    {t(`methods.${name}`)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field
              id="reference"
              label={t('reference')}
              hint={t('referenceHint')}
              error={problem('reference')}
            >
              <Input
                autoComplete="off"
                {...fieldAria('reference', problem('reference'), t('referenceHint'))}
                {...register('reference')}
              />
            </Field>
          </div>
        </div>
        <footer className="border-line flex justify-end gap-2 border-t px-5 py-3.5">
          <Button onClick={onClose}>{t('close')}</Button>
          <Button type="submit" variant="primary" busy={step.isPending}>
            {t('savePayment')}
          </Button>
        </footer>
      </form>
    </Sheet>
  );
}
