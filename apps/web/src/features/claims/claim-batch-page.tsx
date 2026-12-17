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
import { ClaimAnswers, ClaimAnswerSheet, type SavedClaim } from './claim-answer-sheet';
import { ClaimAnswerBadge, ClaimStateBadge } from './claim-state';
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
  /** What the person must give a reason for. Without a claim it is for all of them. */
  const [asked, setAsked] = useState<{ step: 'cancel' | 'correct'; claim?: SavedClaim } | null>(
    null,
  );
  const [answering, setAnswering] = useState<readonly SavedClaim[] | null>(null);

  const isOpen = batch.state === 'READY' || batch.state === 'SENT';
  const isSent = batch.state === 'SENT';
  const isAnswered = claims.some(({ answers }) =>
    answers.some(({ cancelReason }) => cancelReason === null),
  );
  const hasAnswers = isSent || claims.some(({ answers }) => answers.length > 0);
  const waiting = claims.filter(
    ({ cancelReason, answer }) =>
      cancelReason === null && (answer === null || answer === 'ACCEPTED'),
  );
  const ask = (next: typeof asked) => {
    step.reset();
    setAsked(next);
    window.scrollTo({ top: 0 });
  };
  const facts: [string, string][] = [
    [t('payer'), batch.payerName],
    [t('period'), t('fromTo', { from: format.day(batch.from), to: format.day(batch.to) })],
    [t('claims'), format.number(batch.claims)],
    [t('trips'), format.number(batch.trips)],
    [t('total'), format.money(batch.total, currency)],
    ...(isSent ? [[t('paid'), format.money(batch.paid, currency)] as [string, string]] : []),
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
            {isOpen && Number(batch.paid) === 0 && (
              <Button onClick={() => ask({ step: 'cancel' })}>{t('cancelAll')}</Button>
            )}
            {isOpen && !isAnswered && (
              <Button
                busy={step.isPending && asked === null}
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
            {isSent && waiting.length > 1 && (
              <Button onClick={() => setAnswering(waiting)}>{t('answer.forAll')}</Button>
            )}
            <Button
              variant={isSent ? 'secondary' : 'primary'}
              busy={download.isPending}
              onClick={() => download.mutate()}
            >
              <Download aria-hidden className="size-4" />
              {t('download')}
            </Button>
          </div>
        )}
      </div>
      {asked !== null && (
        <Panel className="flex flex-col gap-3 p-4">
          <ReasonForm
            key={`${asked.step} ${asked.claim?.id ?? ''}`}
            label={
              asked.claim === undefined
                ? t('cancelAllQuestion')
                : t(asked.step === 'cancel' ? 'cancelQuestion' : 'answer.correctQuestion', {
                    number: asked.claim.number,
                  })
            }
            action={t(
              asked.step === 'correct'
                ? 'answer.correct'
                : asked.claim === undefined
                  ? 'cancelAll'
                  : 'cancelOne',
            )}
            placeholder={t('reason')}
            closeLabel={t('close')}
            busy={step.isPending}
            onClose={() => setAsked(null)}
            onSave={(reason) =>
              step.mutate(
                {
                  rest:
                    asked.claim === undefined
                      ? '/cancel'
                      : `/claims/${asked.claim.id}/${asked.step}`,
                  body: { reason },
                },
                { onSuccess: () => setAsked(null) },
              )
            }
          />
          {asked.step === 'correct' && (
            <p className="text-muted">
              {t('answer.correctText', { number: asked.claim?.payerNumber ?? '' })}
            </p>
          )}
          {asked.step === 'cancel' && isSent && (
            <p className="text-warning">{t('cancelSentHint')}</p>
          )}
        </Panel>
      )}
      {step.isError && <Notice tone="danger">{errorText(step.error)}</Notice>}
      {download.isError && <Notice tone="danger">{errorText(download.error)}</Notice>}
      {batch.state === 'TEST' && <Notice>{t('testFile')}</Notice>}
      {batch.state === 'READY' && mayEdit && <Notice>{t('readyText')}</Notice>}
      {isSent && mayEdit && waiting.length > 0 && (
        <Notice>
          {t.rich('answer.sentText', {
            link: (text) => (
              <Link href={`/${company.slug}/claims/answer-file`} className="link">
                {text}
              </Link>
            ),
          })}
        </Notice>
      )}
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
              {hasAnswers && <th scope="col">{t('answer.column')}</th>}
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
                    {claim.corrects !== null && (
                      <p className="text-muted text-xs">
                        {t('answer.corrects')}{' '}
                        <Link
                          className="link"
                          href={`/${company.slug}/claims/${claim.corrects.batchId}`}
                        >
                          {claim.corrects.number}
                        </Link>
                      </p>
                    )}
                    {claim.cancelReason !== null && (
                      <p className="text-muted text-xs whitespace-normal">
                        {t(claim.isCorrected ? 'answer.correctedBecause' : 'cancelledBecause', {
                          reason: claim.cancelReason,
                        })}
                      </p>
                    )}
                    {claim.isCorrected && (
                      <p className="text-xs whitespace-normal">
                        {claim.correctedBy === null ? (
                          <span className="text-warning">{t('answer.correctionWaits')}</span>
                        ) : (
                          <>
                            {t('answer.correctedBy')}{' '}
                            <Link
                              className="link"
                              href={`/${company.slug}/claims/${claim.correctedBy.batchId}`}
                            >
                              {claim.correctedBy.number}
                            </Link>
                          </>
                        )}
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
                  {hasAnswers && (
                    <td data-label={t('answer.column')}>
                      <div className="flex flex-col items-start gap-1">
                        <ClaimAnswerBadge answer={claim.answer} />
                        {Number(claim.paid) > 0 && (
                          <span className="tabular-nums">{format.money(claim.paid, currency)}</span>
                        )}
                        {claim.payerNumber !== null && (
                          <span className="text-muted text-xs">{claim.payerNumber}</span>
                        )}
                        {claim.answers.length > 0 && (
                          <ClaimAnswers
                            batchId={batch.id}
                            currency={currency}
                            claim={claim}
                            mayChange={mayEdit && isSent && !isCancelled}
                          />
                        )}
                      </div>
                    </td>
                  )}
                  {mayEdit && isOpen && (
                    <td className="md:text-right">
                      {!isCancelled && isSent && (
                        <Button
                          aria-label={t('answer.titleOf', { number: claim.number })}
                          onClick={() => setAnswering([claim])}
                        >
                          {t('answer.column')}
                        </Button>
                      )}
                      {!isCancelled && isSent && claim.payerNumber !== null && (
                        <Button
                          variant="quiet"
                          aria-label={t('answer.correctOf', { number: claim.number })}
                          onClick={() => ask({ step: 'correct', claim })}
                        >
                          {t('answer.correct')}
                        </Button>
                      )}
                      {!isCancelled && Number(claim.paid) === 0 && (
                        <Button
                          variant="quiet"
                          aria-label={t('cancelOneOf', { number: claim.number })}
                          onClick={() => ask({ step: 'cancel', claim })}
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
      {answering !== null && (
        <ClaimAnswerSheet
          batchId={batch.id}
          currency={currency}
          claims={answering}
          onClose={() => setAnswering(null)}
        />
      )}
    </>
  );
}
