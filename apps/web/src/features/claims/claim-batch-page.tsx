'use client';

import type { OpenedClaimBatch } from '@armoosa/contracts';
import { ArrowLeft, Download, Printer } from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useState } from 'react';
import { Button, buttonClasses } from '@/components/button';
import { classes } from '@/components/classes';
import { EmptyState, Notice, Skeleton } from '@/components/feedback';
import { Panel } from '@/components/layout';
import { ReasonForm } from '@/components/reason-form';
import { useCompany } from '@/features/auth/session';
import { useFormat } from '@/lib/format';
import { useErrorText } from '@/lib/use-error-text';
import { ClaimStateBadge } from './claim-state';
import { useClaimDownload, useClaimStep, useOpenedClaimBatch } from './queries';

export function ClaimBatchPage({ id }: { id: string }) {
  const t = useTranslations('claims');
  const records = useTranslations('records');
  const errorText = useErrorText();
  const { can, company } = useCompany();
  const opened = useOpenedClaimBatch(id);

  if (!can('claims:view')) {
    return <EmptyState title={records('noAccessTitle')} text={records('noAccessText')} />;
  }
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-5 p-4 md:p-8">
      <Link
        href={`/${company.slug}/claims`}
        className="text-muted hover:text-ink flex items-center gap-1.5 self-start font-medium"
      >
        <ArrowLeft aria-hidden className="size-4" />
        {t('title')}
      </Link>
      {opened.isError && <Notice tone="danger">{errorText(opened.error)}</Notice>}
      {opened.isPending && <Skeleton rows={10} />}
      {opened.data !== undefined && <SavedBatch opened={opened.data} />}
    </div>
  );
}

function SavedBatch({ opened }: { opened: OpenedClaimBatch }) {
  const t = useTranslations('claims');
  const errorText = useErrorText();
  const format = useFormat();
  const { can, company } = useCompany();
  const mayEdit = can('claims:edit');
  const { batch, claims, currency } = opened;
  const step = useClaimStep(batch.id);
  const download = useClaimDownload(batch.id);
  /** The claim to cancel, or all of them. */
  const [cancelling, setCancelling] = useState<(typeof claims)[number] | 'all' | null>(null);

  const isOpen = batch.state === 'READY' || batch.state === 'SENT';
  const ask = (next: typeof cancelling) => {
    step.reset();
    setCancelling(next);
  };
  const facts: [string, string][] = [
    [t('payer'), batch.payerName],
    [t('period'), t('fromTo', { from: format.day(batch.from), to: format.day(batch.to) })],
    [t('claims'), format.number(batch.claims)],
    [t('trips'), format.number(batch.trips)],
    [t('total'), format.money(batch.total, currency)],
  ];

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="flex items-center gap-3 text-2xl font-semibold tracking-tight">
          {t('fileNumber', { number: String(batch.number) })}
          <ClaimStateBadge state={batch.state} />
        </h1>
        {mayEdit && batch.state !== 'CANCELLED' && (
          <div className="flex flex-wrap gap-2">
            {isOpen && <Button onClick={() => ask('all')}>{t('cancelAll')}</Button>}
            {isOpen && (
              <Button
                busy={step.isPending && cancelling === null}
                onClick={() => {
                  ask(null);
                  step.mutate({ rest: '/sent', body: { isSent: batch.state === 'READY' } });
                }}
              >
                {t(batch.state === 'READY' ? 'markSent' : 'notSent')}
              </Button>
            )}
            {isOpen && (
              <Link
                href={`/${company.slug}/claims/${batch.id}/forms`}
                className={buttonClasses('secondary', 'min-h-9 px-3.5')}
              >
                <Printer aria-hidden className="size-4" />
                {t('forms.open')}
              </Link>
            )}
            <Button variant="primary" busy={download.isPending} onClick={() => download.mutate()}>
              <Download aria-hidden className="size-4" />
              {t('download')}
            </Button>
          </div>
        )}
      </div>
      {cancelling !== null && (
        <Panel className="flex flex-col gap-3 p-4">
          <ReasonForm
            key={cancelling === 'all' ? 'all' : cancelling.id}
            label={
              cancelling === 'all'
                ? t('cancelAllQuestion')
                : t('cancelQuestion', { number: cancelling.number })
            }
            action={t(cancelling === 'all' ? 'cancelAll' : 'cancelOne')}
            placeholder={t('reason')}
            closeLabel={t('close')}
            busy={step.isPending}
            onClose={() => setCancelling(null)}
            onSave={(reason) =>
              step.mutate(
                {
                  rest: cancelling === 'all' ? '/cancel' : `/claims/${cancelling.id}/cancel`,
                  body: { reason },
                },
                { onSuccess: () => setCancelling(null) },
              )
            }
          />
          {batch.state === 'SENT' && <p className="text-warning">{t('cancelSentHint')}</p>}
        </Panel>
      )}
      {step.isError && <Notice tone="danger">{errorText(step.error)}</Notice>}
      {download.isError && <Notice tone="danger">{errorText(download.error)}</Notice>}
      {batch.state === 'TEST' && <Notice>{t('testFile')}</Notice>}
      {batch.state === 'READY' && mayEdit && <Notice>{t('readyText')}</Notice>}
      <Panel className="p-5">
        <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-3">
          {facts.map(([label, value]) => (
            <div key={label}>
              <dt className="text-muted">{label}</dt>
              <dd className="font-medium tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
        <p className="text-muted mt-4 text-xs">
          {t('createdBy', { time: format.moment(batch.savedAt), name: batch.savedBy })}
          {batch.sentAt !== null && ` ${t('sentText', { time: format.moment(batch.sentAt) })}`}
        </p>
      </Panel>
      <Panel className="overflow-x-auto">
        <table className="data-table">
          <thead>
            <tr>
              <th scope="col">{t('number')}</th>
              <th scope="col">{t('member')}</th>
              <th scope="col">{t('day')}</th>
              <th scope="col">{t('tripNumbers')}</th>
              <th scope="col">{t('codes')}</th>
              <th scope="col" className="md:text-right">
                {t('amount')}
              </th>
              {mayEdit && isOpen && (
                <th scope="col">
                  <span className="sr-only">{t('cancelOne')}</span>
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {claims.map((claim) => {
              const isCancelled = claim.cancelReason !== null;
              return (
                <tr key={claim.id}>
                  <td className="whitespace-nowrap">
                    <span className={classes('font-medium', isCancelled && 'line-through')}>
                      {claim.number}
                    </span>
                    {claim.cancelReason !== null && (
                      <p className="text-muted text-xs whitespace-normal">
                        {t('cancelledBecause', { reason: claim.cancelReason })}
                      </p>
                    )}
                  </td>
                  <td data-label={t('member')}>{claim.memberName}</td>
                  <td data-label={t('day')} className="whitespace-nowrap">
                    {format.day(claim.serviceDate)}
                  </td>
                  <td data-label={t('tripNumbers')} className="tabular-nums">
                    {claim.tripNumbers.join(', ')}
                  </td>
                  <td data-label={t('codes')}>{claim.codes.join(', ')}</td>
                  <td
                    data-label={t('amount')}
                    className={classes(
                      'tabular-nums md:text-right',
                      isCancelled && 'text-muted line-through',
                    )}
                  >
                    {format.money(claim.total, currency)}
                  </td>
                  {mayEdit && isOpen && (
                    <td className="md:text-right">
                      {!isCancelled && (
                        <Button
                          variant="quiet"
                          aria-label={t('cancelOneOf', { number: claim.number })}
                          onClick={() => {
                            ask(claim);
                            window.scrollTo({ top: 0 });
                          }}
                        >
                          {t('cancelOne')}
                        </Button>
                      )}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </Panel>
    </>
  );
}
