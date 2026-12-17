'use client';

import { CLAIM_BATCH_FILTERS } from '@armoosa/contracts';
import { missingForClaims } from '@armoosa/domain';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useState } from 'react';
import { Button, buttonClasses } from '@/components/button';
import { classes } from '@/components/classes';
import { EmptyState, Notice, Skeleton } from '@/components/feedback';
import { Select } from '@/components/field';
import { Page, Panel } from '@/components/layout';
import { useCompany } from '@/features/auth/session';
import { useFormat } from '@/lib/format';
import { useErrorText } from '@/lib/use-error-text';
import { ClaimStateBadge } from './claim-state';
import { NewClaimsSheet } from './new-claims-sheet';
import { useClaimBatches, useClaimSetup } from './queries';

export function ClaimsPage() {
  const t = useTranslations('claims');
  const records = useTranslations('records');
  const errorText = useErrorText();
  const format = useFormat();
  const { can, company } = useCompany();
  const [state, setState] = useState('ALL');
  const [page, setPage] = useState(1);
  const [adding, setAdding] = useState(false);
  const batches = useClaimBatches(state, page);
  const setup = useClaimSetup();

  if (!can('claims:view')) {
    return <EmptyState title={records('noAccessTitle')} text={records('noAccessText')} />;
  }
  const { items = [], total = 0, pageSize = 1 } = batches.data ?? {};
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const isSetUp = setup.data !== undefined && missingForClaims(setup.data).length === 0;

  return (
    <Page
      title={t('title')}
      text={t('text')}
      actions={
        <div className="flex flex-wrap gap-2">
          <Link
            href={`/${company.slug}/claims/setup`}
            className={buttonClasses('secondary', 'min-h-9 px-3.5')}
          >
            {t('setup')}
          </Link>
          {can('claims:edit') && (
            <Link
              href={`/${company.slug}/claims/answer-file`}
              className={buttonClasses('secondary', 'min-h-9 px-3.5')}
            >
              {t('answerFile.open')}
            </Link>
          )}
          {can('claims:edit') && (
            <Button variant="primary" disabled={!isSetUp} onClick={() => setAdding(true)}>
              {t('new')}
            </Button>
          )}
        </div>
      }
      toolbar={
        <>
          <Select
            aria-label={t('filter')}
            className="max-w-48"
            value={state}
            onChange={(event) => {
              setState(event.target.value);
              setPage(1);
            }}
          >
            {CLAIM_BATCH_FILTERS.map((name) => (
              <option key={name} value={name}>
                {t(`filters.${name}`)}
              </option>
            ))}
          </Select>
          {batches.data !== undefined && (
            <p role="status" className="text-muted px-1 tabular-nums">
              {records('total', { count: total })}
            </p>
          )}
        </>
      }
    >
      {setup.data !== undefined && !isSetUp && (
        <Notice tone="warning">
          {t('setupIncomplete')}{' '}
          <Link href={`/${company.slug}/claims/setup`} className="link">
            {t('openSetup')}
          </Link>
        </Notice>
      )}
      {batches.isError && <Notice tone="danger">{errorText(batches.error)}</Notice>}
      <Panel className={classes('overflow-x-auto', batches.isPlaceholderData && 'opacity-70')}>
        {batches.isPending && <Skeleton />}
        {batches.isSuccess && total === 0 && (
          <EmptyState
            title={t(state === 'ALL' ? 'emptyTitle' : 'nothingTitle')}
            text={t(state === 'ALL' ? 'emptyText' : 'nothingText')}
          />
        )}
        {items.length > 0 && (
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">{t('file')}</th>
                <th scope="col">{t('payer')}</th>
                <th scope="col">{t('period')}</th>
                <th scope="col">{t('claims')}</th>
                <th scope="col">{t('trips')}</th>
                <th scope="col">{t('created')}</th>
                <th scope="col">{t('state')}</th>
                <th scope="col" className="md:text-right">
                  {t('total')}
                </th>
                <th scope="col" className="md:text-right">
                  {t('paid')}
                </th>
              </tr>
            </thead>
            <tbody>
              {items.map((batch) => (
                <tr key={batch.id} className="hover:bg-canvas/60 relative">
                  <td className="whitespace-nowrap">
                    <Link
                      href={`/${company.slug}/claims/${batch.id}`}
                      prefetch={false}
                      className="font-medium tabular-nums after:absolute after:inset-0"
                    >
                      {t('fileNumber', { number: String(batch.number) })}
                    </Link>
                    {batch.isVoid && <p className="text-muted text-xs">{t('void.file')}</p>}
                  </td>
                  <td data-label={t('payer')}>{batch.payerName}</td>
                  <td data-label={t('period')}>
                    {t('fromTo', { from: format.day(batch.from), to: format.day(batch.to) })}
                  </td>
                  <td data-label={t('claims')} className="tabular-nums">
                    {format.number(batch.claims)}
                  </td>
                  <td data-label={t('trips')} className="tabular-nums">
                    {format.number(batch.trips)}
                  </td>
                  <td data-label={t('created')} className="whitespace-nowrap">
                    {format.moment(batch.savedAt)}
                  </td>
                  <td data-label={t('state')}>
                    <ClaimStateBadge state={batch.state} />
                    {batch.state === 'SENT' && batch.waiting > 0 && (
                      <p className="text-muted mt-1 text-xs">
                        {t('waiting', { count: batch.waiting })}
                      </p>
                    )}
                    {batch.refused > 0 && (
                      <p className="text-danger mt-1 text-xs">
                        {t('refused', { count: batch.refused })}
                      </p>
                    )}
                  </td>
                  <td data-label={t('total')} className="tabular-nums md:text-right">
                    {format.money(batch.isVoid ? `-${batch.total}` : batch.total)}
                  </td>
                  <td data-label={t('paid')} className="tabular-nums md:text-right">
                    {batch.state === 'SENT' && !batch.isVoid ? format.money(batch.paid) : '–'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>
      {pages > 1 && (
        <div className="flex items-center justify-end gap-3">
          <span className="text-muted">{records('pageOf', { page, pages })}</span>
          <Button disabled={page <= 1} onClick={() => setPage(page - 1)}>
            {records('previous')}
          </Button>
          <Button disabled={page >= pages} onClick={() => setPage(page + 1)}>
            {records('next')}
          </Button>
        </div>
      )}
      {adding && <NewClaimsSheet onClose={() => setAdding(false)} />}
    </Page>
  );
}
