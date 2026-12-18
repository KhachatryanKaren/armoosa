'use client';

import { INVOICE_FILTERS } from '@armoosa/contracts';
import { Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useState } from 'react';
import { Button } from '@/components/button';
import { classes } from '@/components/classes';
import { EmptyState, Notice, Skeleton } from '@/components/feedback';
import { Select } from '@/components/field';
import { Page, Panel } from '@/components/layout';
import { useCompany } from '@/features/auth/session';
import { useFormat } from '@/lib/format';
import { useErrorText } from '@/lib/use-error-text';
import { InvoiceStateBadge } from './invoice-state';
import { NewInvoiceSheet } from './new-invoice-sheet';
import { useInvoices } from './queries';

export function InvoicesPage() {
  const t = useTranslations('invoices');
  const records = useTranslations('records');
  const errorText = useErrorText();
  const format = useFormat();
  const { can, company } = useCompany();
  const [state, setState] = useState('ALL');
  const [page, setPage] = useState(1);
  const [adding, setAdding] = useState(false);
  const invoices = useInvoices(state, page);

  if (!can('invoices:view')) {
    return <EmptyState title={records('noAccessTitle')} text={records('noAccessText')} />;
  }
  const { items = [], total = 0, pageSize = 1 } = invoices.data ?? {};
  const pages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <Page
      title={t('title')}
      text={t('text')}
      actions={
        can('invoices:edit') && (
          <Button variant="primary" onClick={() => setAdding(true)}>
            <Plus aria-hidden className="size-4" />
            {t('new')}
          </Button>
        )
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
            {INVOICE_FILTERS.map((name) => (
              <option key={name} value={name}>
                {t(`filters.${name}`)}
              </option>
            ))}
          </Select>
        </>
      }
    >
      {invoices.data !== undefined && (
        <dl className="grid gap-2.5 sm:grid-cols-3">
          <Tile label={t('title')} value={format.number(invoices.data.invoices)} />
          <Tile label={t('balanceDue')} value={format.money(invoices.data.balanceDue)} />
          <Tile
            label={t('overdue')}
            value={format.number(invoices.data.overdueInvoices)}
            {...(invoices.data.overdueInvoices > 0 && {
              isBad: true,
              aside: format.money(invoices.data.overdue),
            })}
          />
        </dl>
      )}
      {invoices.isError && <Notice tone="danger">{errorText(invoices.error)}</Notice>}
      <Panel className={classes('overflow-x-auto', invoices.isPlaceholderData && 'opacity-70')}>
        {invoices.isPending && <Skeleton />}
        {invoices.isSuccess && total === 0 && (
          <EmptyState
            title={t(state === 'ALL' ? 'emptyTitle' : 'nothingTitle')}
            text={t(state === 'ALL' ? 'emptyText' : 'nothingText')}
          />
        )}
        {items.length > 0 && (
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">{t('number')}</th>
                <th scope="col">{t('payer')}</th>
                <th scope="col">{t('period')}</th>
                <th scope="col" className="md:text-right">
                  {t('trips')}
                </th>
                <th scope="col" className="md:text-right">
                  {t('total')}
                </th>
                <th scope="col" className="md:text-right">
                  {t('balanceShort')}
                </th>
                <th scope="col">{t('dueOn')}</th>
                <th scope="col">{t('state')}</th>
              </tr>
            </thead>
            <tbody>
              {items.map((invoice) => (
                <tr key={invoice.id} className="hover:bg-canvas/60 relative">
                  <td className="whitespace-nowrap">
                    <Link
                      href={`/${company.slug}/invoices/${invoice.id}`}
                      prefetch={false}
                      className="text-accent font-semibold tabular-nums after:absolute after:inset-0"
                    >
                      {invoice.number ?? t('draft')}
                    </Link>
                  </td>
                  <td data-label={t('payer')}>
                    {invoice.memberName ?? invoice.payerName}
                    {invoice.memberName !== null && (
                      <span className="text-muted block text-xs">{invoice.payerName}</span>
                    )}
                  </td>
                  <td data-label={t('period')}>
                    {t('fromTo', { from: format.day(invoice.from), to: format.day(invoice.to) })}
                  </td>
                  <td data-label={t('trips')} className="tabular-nums md:text-right">
                    {format.number(invoice.trips)}
                  </td>
                  <td data-label={t('total')} className="tabular-nums md:text-right">
                    {format.money(invoice.total)}
                  </td>
                  <td data-label={t('balanceShort')} className="tabular-nums md:text-right">
                    {invoice.state === 'DRAFT' ? '–' : format.money(invoice.balance)}
                  </td>
                  <td data-label={t('dueOn')} className="whitespace-nowrap">
                    {invoice.dueOn === null ? '–' : format.day(invoice.dueOn)}
                  </td>
                  <td data-label={t('state')}>
                    <InvoiceStateBadge state={invoice.state} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>
      {total > 0 && (
        <div className="flex flex-wrap items-center justify-end gap-3">
          <p role="status" className="text-muted mr-auto">
            {t('count', { count: total })}
          </p>
          {pages > 1 && (
            <>
              <span className="text-muted">{records('pageOf', { page, pages })}</span>
              <Button disabled={page <= 1} onClick={() => setPage(page - 1)}>
                {records('previous')}
              </Button>
              <Button disabled={page >= pages} onClick={() => setPage(page + 1)}>
                {records('next')}
              </Button>
            </>
          )}
        </div>
      )}
      {adding && (
        <NewInvoiceSheet
          onClose={() => setAdding(false)}
          onSeveral={() => {
            setAdding(false);
            setState('DRAFT');
            setPage(1);
          }}
        />
      )}
    </Page>
  );
}

interface TileProps {
  readonly label: string;
  readonly value: string;
  readonly aside?: string;
  readonly isBad?: boolean;
}

function Tile({ label, value, aside, isBad = false }: TileProps) {
  return (
    <Panel className="px-4 py-3">
      <dt className="text-muted text-xs font-semibold">{label}</dt>
      <dd className="mt-0.5 flex items-baseline justify-between gap-3 tabular-nums">
        <span className={classes('text-xl font-semibold', isBad && 'text-danger')}>{value}</span>
        {aside !== undefined && <span className="text-danger font-medium">{aside}</span>}
      </dd>
    </Panel>
  );
}
