'use client';

import { CHARGE_STATES } from '@armoosa/contracts';
import { ListChecks } from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { Button } from '@/components/button';
import { classes } from '@/components/classes';
import { Badge, EmptyState, Notice, Skeleton } from '@/components/feedback';
import { Input, Select } from '@/components/field';
import { Page, Panel } from '@/components/layout';
import { useCompany } from '@/features/auth/session';
import { TripStatusBadge } from '@/features/trips/trip-status';
import { addDays, lastMonth, useFormat } from '@/lib/format';
import { useDebounced } from '@/lib/use-debounced';
import { useErrorText } from '@/lib/use-error-text';
import { ChargeSheet } from './charge-sheet';
import { ManyCharges } from './many-charges';
import { useCharges } from './queries';

const PERIODS = ['all', 'thisMonth', 'lastMonth', 'week'] as const;
type Period = (typeof PERIODS)[number];

function rangeOf(period: Period, today: string): { from: string; to: string } {
  const monthStart = `${today.slice(0, 7)}-01`;
  switch (period) {
    case 'all':
      return { from: '', to: '' };
    case 'thisMonth':
      return { from: monthStart, to: today };
    case 'lastMonth':
      return lastMonth(today);
    case 'week':
      return { from: addDays(today, -6), to: today };
  }
}

export function ChargesPage() {
  const t = useTranslations('charges');
  const trips = useTranslations('trips');
  const records = useTranslations('records');
  const errorText = useErrorText();
  const format = useFormat();
  const { can } = useCompany();
  const pathname = usePathname();
  const router = useRouter();
  const opened = useSearchParams().get('open');
  const [state, setState] = useState<string>('TODO');
  const [period, setPeriod] = useState<Period>('all');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [isMany, setIsMany] = useState(false);
  const range = rangeOf(period, format.today);
  const settledSearch = useDebounced(search);
  const charges = useCharges({
    ...range,
    state,
    search: settledSearch,
    page: String(page),
  });

  if (!can('invoices:view')) {
    return <EmptyState title={records('noAccessTitle')} text={records('noAccessText')} />;
  }
  const { items = [], total = 0, pageSize = 1, sum = '0', toApprove = 0 } = charges.data ?? {};
  const pages = Math.max(1, Math.ceil(total / pageSize));
  // Saving the last charge of the last page leaves that page empty.
  if (charges.data !== undefined && !charges.isPlaceholderData && page > pages) {
    setPage(pages);
  }
  const hrefOf = (tripId: string) => `${pathname}?open=${tripId}`;
  const place = items.findIndex(({ trip }) => trip.id === opened);
  const next = items
    .slice(place + 1)
    .find(({ trip, charge }) => trip.id !== opened && (charge === null || charge.isOutdated));

  return (
    <Page
      title={t('title')}
      text={t('text')}
      actions={
        can('invoices:edit') && (
          <Button variant="primary" onClick={() => setIsMany(true)}>
            <ListChecks aria-hidden className="size-4" />
            {t('many.open')}
          </Button>
        )
      }
      toolbar={
        <>
          <Input
            type="search"
            aria-label={trips('search')}
            placeholder={trips('search')}
            className="max-w-xs"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
          />
          <Select
            aria-label={t('state')}
            className="max-w-44"
            value={state}
            onChange={(event) => {
              setState(event.target.value);
              setPage(1);
            }}
          >
            {CHARGE_STATES.map((name) => (
              <option key={name} value={name}>
                {t(`states.${name}`)}
              </option>
            ))}
          </Select>
          <Select
            aria-label={trips('period')}
            className="max-w-44"
            value={period}
            onChange={(event) => {
              setPeriod(event.target.value as Period);
              setPage(1);
            }}
          >
            {PERIODS.map((name) => (
              <option key={name} value={name}>
                {t(`periods.${name}`)}
              </option>
            ))}
          </Select>
          {charges.data !== undefined && (
            <p role="status" className="text-muted px-1 tabular-nums">
              {state === 'TODO' || state === 'APPROVAL'
                ? records('total', { count: total })
                : `${records('total', { count: total })} · ${t('sum', { amount: format.money(sum) })}`}
            </p>
          )}
        </>
      }
    >
      {toApprove > 0 && state !== 'APPROVAL' && (
        <div className="bg-warning-soft text-warning flex flex-wrap items-center justify-between gap-3 rounded-lg px-3.5 py-2.5">
          <p>{t('toApprove', { count: toApprove })}</p>
          <Button
            onClick={() => {
              setState('APPROVAL');
              setPeriod('all');
              setSearch('');
              setPage(1);
            }}
          >
            {t('showToApprove')}
          </Button>
        </div>
      )}
      {charges.isError && <Notice tone="danger">{errorText(charges.error)}</Notice>}
      <Panel className={classes('overflow-x-auto', charges.isPlaceholderData && 'opacity-70')}>
        {charges.isPending && <Skeleton />}
        {charges.isSuccess && total === 0 && (
          <EmptyState
            title={t(state === 'TODO' ? 'doneTitle' : 'emptyTitle')}
            text={t(state === 'TODO' ? 'doneText' : 'emptyText')}
          />
        )}
        {items.length > 0 && (
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">{trips('passenger')}</th>
                <th scope="col">{t('day')}</th>
                <th scope="col">{trips('statusTitle')}</th>
                <th scope="col">{trips('payer')}</th>
                <th scope="col">{t('miles')}</th>
                <th scope="col" className="md:text-right">
                  {t('price')}
                </th>
              </tr>
            </thead>
            <tbody>
              {items.map(({ trip, charge }) => (
                <tr key={trip.id} className="hover:bg-canvas/60 relative">
                  <td>
                    <Link
                      href={hrefOf(trip.id)}
                      scroll={false}
                      prefetch={false}
                      className="font-medium after:absolute after:inset-0"
                    >
                      {trip.memberName}
                    </Link>
                    <span className="text-muted block text-xs">
                      {`${trip.number} · ${trip.levelOfService}`}
                    </span>
                  </td>
                  <td data-label={t('day')} className="whitespace-nowrap">
                    {format.day(trip.serviceDate)}
                  </td>
                  <td data-label={trips('statusTitle')}>
                    <TripStatusBadge status={trip.status} />
                  </td>
                  <td data-label={trips('payer')}>
                    {trip.payerName ?? <span className="text-muted">{t('noPayer')}</span>}
                  </td>
                  <td data-label={t('miles')} className="tabular-nums">
                    {charge === null || trip.status !== 'COMPLETED'
                      ? '–'
                      : format.number(Number(charge.loadedMiles))}
                  </td>
                  <td
                    data-label={t('price')}
                    className="whitespace-nowrap tabular-nums md:text-right"
                  >
                    <span>
                      {charge === null ? '–' : format.money(charge.total)}
                      {charge !== null && charge.notBilledReason !== null && (
                        <span className="text-muted block text-xs">{t('notBilled')}</span>
                      )}
                      {charge?.isOutdated === true && (
                        <span className="block">
                          <Badge tone="warning">{t('check')}</Badge>
                        </span>
                      )}
                    </span>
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
      {isMany && (
        <ManyCharges
          filter={{ ...range, search: settledSearch }}
          onClose={() => setIsMany(false)}
        />
      )}
      {opened !== null && (
        <ChargeSheet
          key={opened}
          tripId={opened}
          onClose={() => router.push(pathname, { scroll: false })}
          {...(next !== undefined && {
            onNext: () => router.replace(hrefOf(next.trip.id), { scroll: false }),
          })}
        />
      )}
    </Page>
  );
}
