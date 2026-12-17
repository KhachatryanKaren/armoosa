'use client';

import { TRIP_STATUSES } from '@armoosa/domain';
import { CalendarDays, ClipboardCheck, Plus, Search } from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { Button } from '@/components/button';
import { classes } from '@/components/classes';
import { EmptyState, Notice, Skeleton } from '@/components/feedback';
import { Input, Select } from '@/components/field';
import { Page, Panel } from '@/components/layout';
import { useCompany } from '@/features/auth/session';
import { ImportTrips } from '@/features/import/import-trips';
import { addDays, useFormat } from '@/lib/format';
import { useDebounced } from '@/lib/use-debounced';
import { useErrorText } from '@/lib/use-error-text';
import { useTrips } from './queries';
import { NEW_TRIP, OUTSIDE_TRIP, TripSheet } from './trip-sheet';
import { placeOf, TripStatusBadge } from './trip-status';

const PERIODS = ['today', 'tomorrow', 'week', 'upcoming', 'all'] as const;
type Period = (typeof PERIODS)[number];

function rangeOf(period: Period, today: string): { from: string; to: string } {
  switch (period) {
    case 'today':
      return { from: today, to: today };
    case 'tomorrow':
      return { from: addDays(today, 1), to: addDays(today, 1) };
    case 'week':
      return { from: today, to: addDays(today, 6) };
    case 'upcoming':
      return { from: today, to: '' };
    case 'all':
      return { from: '', to: '' };
  }
}

export function TripsPage() {
  const t = useTranslations('trips');
  const records = useTranslations('records');
  const errorText = useErrorText();
  const format = useFormat();
  const { can } = useCompany();
  const pathname = usePathname();
  const router = useRouter();
  const opened = useSearchParams().get('open');
  const [period, setPeriod] = useState<Period>('upcoming');
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const settledSearch = useDebounced(search);
  const trips = useTrips({
    ...rangeOf(period, format.today),
    status,
    search: settledSearch,
    page: String(page),
  });

  if (!can('trips:view')) {
    return <EmptyState title={records('noAccessTitle')} text={records('noAccessText')} />;
  }
  const { items = [], total = 0, pageSize = 1 } = trips.data ?? {};
  const pages = Math.max(1, Math.ceil(total / pageSize));
  // Deleting the last record of the last page leaves that page empty.
  if (trips.data !== undefined && !trips.isPlaceholderData && page > pages) {
    setPage(pages);
  }
  const open = (id: string) => router.push(`${pathname}?open=${id}`, { scroll: false });

  return (
    <Page
      title={t('title')}
      text={t('text')}
      isTitleHidden
      actions={
        <div className="flex w-full flex-wrap items-center gap-2">
          <div className="relative w-full max-w-xs">
            <Search
              aria-hidden
              className="text-muted pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
            />
            <Input
              type="search"
              aria-label={t('search')}
              placeholder={t('search')}
              className="pl-9"
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(1);
              }}
            />
          </div>
          <div className="w-44">
            <Select
              aria-label={t('statusTitle')}
              value={status}
              onChange={(event) => {
                setStatus(event.target.value);
                setPage(1);
              }}
            >
              <option value="">{t('anyStatus')}</option>
              {TRIP_STATUSES.map((name) => (
                <option key={name} value={name}>
                  {t(`status.${name}`)}
                </option>
              ))}
            </Select>
          </div>
          <span className="flex items-center gap-2">
            <CalendarDays aria-hidden className="text-muted size-4" />
            <span className="w-44">
              <Select
                aria-label={t('period')}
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
            </span>
          </span>
          {can('trips:edit') && (
            <div className="flex flex-wrap gap-2 lg:ml-auto">
              <ImportTrips />
              {can('dispatch:edit') && (
                <Button onClick={() => open(OUTSIDE_TRIP)}>
                  <ClipboardCheck aria-hidden className="size-4" />
                  {t('outside.add')}
                </Button>
              )}
              <Button variant="primary" onClick={() => open(NEW_TRIP)}>
                <Plus aria-hidden className="size-4" />
                {t('add')}
              </Button>
            </div>
          )}
        </div>
      }
    >
      {trips.isError && <Notice tone="danger">{errorText(trips.error)}</Notice>}
      <Panel className={classes('overflow-x-auto', trips.isPlaceholderData && 'opacity-70')}>
        {trips.isPending && <Skeleton />}
        {trips.isSuccess && total === 0 && (
          <EmptyState title={t('emptyTitle')} text={t('emptyText')} />
        )}
        {items.length > 0 && (
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">{t('columns.number')}</th>
                <th scope="col">{t('columns.day')}</th>
                <th scope="col">{t('time')}</th>
                <th scope="col">{t('columns.appointment')}</th>
                <th scope="col">{t('passenger')}</th>
                <th scope="col">{t('route')}</th>
                <th scope="col">{t('columns.levelOfService')}</th>
                <th scope="col">{t('run')}</th>
                <th scope="col">{t('payer')}</th>
                <th scope="col">{t('statusTitle')}</th>
              </tr>
            </thead>
            <tbody>
              {items.map((trip) => (
                <tr key={trip.id} className="hover:bg-canvas/60 relative">
                  <td className="tabular-nums">{`#${trip.number}`}</td>
                  <td data-label={t('columns.day')} className="whitespace-nowrap tabular-nums">
                    {format.day(trip.serviceDate)}
                  </td>
                  <td data-label={t('time')} className="whitespace-nowrap tabular-nums">
                    {trip.pickupAt === null ? (
                      <span className="text-muted">{t('noTime')}</span>
                    ) : (
                      format.time(trip.pickupAt)
                    )}
                  </td>
                  <td
                    data-label={t('columns.appointment')}
                    className="whitespace-nowrap tabular-nums"
                  >
                    {trip.appointmentAt === null ? '–' : format.time(trip.appointmentAt)}
                  </td>
                  <td data-label={t('passenger')}>
                    <Link
                      href={`${pathname}?open=${trip.id}`}
                      scroll={false}
                      prefetch={false}
                      className="font-medium whitespace-nowrap after:absolute after:inset-0"
                    >
                      {trip.memberName}
                    </Link>
                  </td>
                  <td data-label={t('route')} className="min-w-72">
                    <span>
                      {placeOf(trip.pickupLabel, trip.pickupAddress)}
                      {trip.stops.length > 0 && (
                        <span className="text-muted block text-xs">
                          {t('stops.count', { count: trip.stops.length })}
                        </span>
                      )}
                      <span className="text-muted block">
                        {`→ ${placeOf(trip.dropoffLabel, trip.dropoffAddress)}`}
                      </span>
                    </span>
                  </td>
                  <td data-label={t('columns.levelOfService')}>{trip.levelOfService}</td>
                  <td data-label={t('run')}>
                    {trip.runName ?? (
                      <span className="text-muted">
                        {trip.isOutside ? t('outside.short') : t('noRun')}
                      </span>
                    )}
                  </td>
                  <td data-label={t('payer')}>
                    {trip.payerName ?? <span className="text-muted">–</span>}
                  </td>
                  <td data-label={t('statusTitle')}>
                    <span>
                      <TripStatusBadge status={trip.status} />
                      {trip.isCorrected && (
                        <span className="text-muted block text-xs">{t('corrected')}</span>
                      )}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>
      {(trips.data !== undefined || pages > 1) && (
        <div className="flex items-center justify-end gap-3">
          {trips.data !== undefined && (
            <p role="status" className="text-muted mr-auto">
              {records('total', { count: total })}
            </p>
          )}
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
      {opened !== null && (
        <TripSheet
          key={opened}
          id={opened === NEW_TRIP || opened === OUTSIDE_TRIP ? null : opened}
          outside={opened === OUTSIDE_TRIP}
          onClose={() => router.push(pathname, { scroll: false })}
        />
      )}
    </Page>
  );
}
