'use client';

import { canEditTrip, nextSteps, TRIP_STATUSES } from '@armoosa/domain';
import { Ban, CalendarDays, ClipboardCheck, Eye, MessageSquare, Pencil, Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { Button } from '@/components/button';
import { classes } from '@/components/classes';
import { EmptyState, Notice, Skeleton } from '@/components/feedback';
import { SearchInput, Select } from '@/components/field';
import { Page, Panel } from '@/components/layout';
import { ACTIONS_CELL, rowButton, RowMenu, RowMenuLink } from '@/components/row-menu';
import { ChoiceCell, ChoiceHead, useRowChoice } from '@/components/row-choice';
import { useCompany } from '@/features/auth/session';
import { ImportTrips } from '@/features/import/import-trips';
import { addDays, useFormat } from '@/lib/format';
import { useDebounced } from '@/lib/use-debounced';
import { useErrorText } from '@/lib/use-error-text';
import { useTrips } from './queries';
import { TripChoice, useCanChooseTrips } from './trip-choice';
import { NEW_TRIP, OUTSIDE_TRIP, TRIP_TASKS, TripSheet, type TripTask } from './trip-sheet';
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
  const { can, company } = useCompany();
  const pathname = usePathname();
  const router = useRouter();
  const params = useSearchParams();
  const opened = params.get('open');
  const task = TRIP_TASKS.find((name) => name === params.get('task')) ?? null;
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

  const { items = [], total = 0, pageSize = 1 } = trips.data ?? {};
  const canChoose = useCanChooseTrips();
  const choice = useRowChoice(items);
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (!can('trips:view')) {
    return <EmptyState title={records('noAccessTitle')} text={records('noAccessText')} />;
  }
  // Deleting the last record of the last page leaves that page empty.
  if (trips.data !== undefined && !trips.isPlaceholderData && page > pages) {
    setPage(pages);
  }
  const hrefOf = (id: string, what?: TripTask) =>
    `${pathname}?open=${id}${what === undefined ? '' : `&task=${what}`}`;
  const open = (id: string) => router.push(hrefOf(id), { scroll: false });

  return (
    <Page
      title={t('title')}
      text={t('text')}
      toolbar={
        <>
          <SearchInput
            label={t('search')}
            value={search}
            onChange={(value) => {
              setSearch(value);
              setPage(1);
            }}
          />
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
        </>
      }
      actions={
        can('trips:edit') && (
          <>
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
          </>
        )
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
                {canChoose && <ChoiceHead choice={choice} />}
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
                <th scope="col" className={ACTIONS_CELL}>
                  {records('actions')}
                </th>
              </tr>
            </thead>
            <tbody>
              {items.map((trip) => (
                <tr key={trip.id} className="hover:bg-canvas/60 relative">
                  {canChoose && (
                    <ChoiceCell choice={choice} id={trip.id} name={`#${trip.number}`} />
                  )}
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
                      href={hrefOf(trip.id)}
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
                  <td data-label={records('actions')} className={ACTIONS_CELL}>
                    <TripActions
                      href={hrefOf(trip.id)}
                      editHref={
                        can('trips:edit') && canEditTrip(trip.status)
                          ? hrefOf(trip.id, 'edit')
                          : null
                      }
                      messagesHref={
                        can('dispatch:view') && trip.runName !== null
                          ? `/${company.slug}/messages?trip=${trip.id}`
                          : null
                      }
                      cancelHref={
                        can('dispatch:edit') && nextSteps(trip.status).includes('CANCELLED')
                          ? hrefOf(trip.id, 'cancel')
                          : null
                      }
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>
      {canChoose && <TripChoice choice={choice} />}
      {(trips.data !== undefined || pages > 1) && (
        <div className="flex items-center justify-end gap-3">
          {trips.data !== undefined && (
            <p role="status" className="text-muted mr-auto">
              {total === 0
                ? records('total', { count: 0 })
                : records('showing', {
                    from: (page - 1) * pageSize + 1,
                    to: (page - 1) * pageSize + items.length,
                    total,
                  })}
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
          key={`${opened}-${task}`}
          startsWith={task}
          id={opened === NEW_TRIP || opened === OUTSIDE_TRIP ? null : opened}
          outside={opened === OUTSIDE_TRIP}
          onClose={() => router.push(pathname, { scroll: false })}
        />
      )}
    </Page>
  );
}

interface TripActionsProps {
  readonly href: string;
  /** `null` for what this person may not do, or not with this trip. */
  readonly editHref: string | null;
  readonly messagesHref: string | null;
  readonly cancelHref: string | null;
}

function TripActions({ href, editHref, messagesHref, cancelHref }: TripActionsProps) {
  const t = useTranslations('trips');
  const records = useTranslations('records');
  return (
    <span className="relative z-1 flex justify-end">
      {editHref !== null && (
        <Link
          href={editHref}
          scroll={false}
          prefetch={false}
          title={t('edit')}
          aria-label={t('edit')}
          className={rowButton}
        >
          <Pencil aria-hidden className="size-4" />
        </Link>
      )}
      <RowMenu label={records('more')}>
        <RowMenuLink href={href} icon={Eye}>
          {records('open')}
        </RowMenuLink>
        {editHref !== null && (
          <RowMenuLink href={editHref} icon={Pencil}>
            {t('edit')}
          </RowMenuLink>
        )}
        {messagesHref !== null && (
          <RowMenuLink href={messagesHref} icon={MessageSquare}>
            {t('chat')}
          </RowMenuLink>
        )}
        {cancelHref !== null && (
          <RowMenuLink href={cancelHref} icon={Ban} isDanger>
            {t('step.CANCELLED')}
          </RowMenuLink>
        )}
      </RowMenu>
    </span>
  );
}
