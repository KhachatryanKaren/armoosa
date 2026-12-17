'use client';

import { ChevronLeft, ChevronRight, ListChecks, Map as MapIcon, MapPin } from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useState } from 'react';
import { Button } from '@/components/button';
import { classes } from '@/components/classes';
import { EmptyState, Notice, Skeleton } from '@/components/feedback';
import { Input } from '@/components/field';
import { useCompany } from '@/features/auth/session';
import { useTrips } from '@/features/trips/queries';
import { placeOf, TripStatusBadge } from '@/features/trips/trip-status';
import { addDays, useFormat } from '@/lib/format';
import { useDebounced } from '@/lib/use-debounced';
import { useErrorText } from '@/lib/use-error-text';
import { Box } from './box';

/** Both boxes show the same day. */
export interface DayProps {
  readonly day: string;
  readonly onDay: (day: string) => void;
}

/** The place for the map. It stays empty until the product has a maps provider. */
export function Routes({ day, onDay }: DayProps) {
  const t = useTranslations('dashboard');
  const format = useFormat();
  return (
    <Box
      icon={MapIcon}
      title={t('boxes.ROUTES')}
      aside={
        <div className="flex items-center gap-2">
          <Button iconOnly aria-label={t('previousDay')} onClick={() => onDay(addDays(day, -1))}>
            <ChevronLeft aria-hidden className="size-4" />
          </Button>
          <span className="border-line grid min-h-9 min-w-28 place-items-center rounded-lg border px-3 font-semibold tabular-nums">
            {format.day(day)}
          </span>
          <Button iconOnly aria-label={t('nextDay')} onClick={() => onDay(addDays(day, 1))}>
            <ChevronRight aria-hidden className="size-4" />
          </Button>
        </div>
      }
    >
      <div className="bg-canvas flex h-64 flex-col items-center justify-center gap-1.5 bg-[linear-gradient(var(--line)_1px,transparent_1px),linear-gradient(90deg,var(--line)_1px,transparent_1px)] bg-size-[2.5rem_2.5rem] bg-center px-6 text-center">
        <span className="bg-surface border-line flex flex-col items-center gap-1 rounded-xl border px-6 py-4">
          <MapPin aria-hidden className="text-accent size-6" />
          <span className="font-semibold">{t('noMap')}</span>
          <span className="text-muted max-w-xs">{t('noMapText')}</span>
        </span>
      </div>
    </Box>
  );
}

export function DayTrips({ day, onDay }: DayProps) {
  const t = useTranslations('dashboard');
  const trips = useTranslations('trips');
  const errorText = useErrorText();
  const format = useFormat();
  const { company } = useCompany();
  const [search, setSearch] = useState('');
  const settledSearch = useDebounced(search);
  const { data, error, isPending, isPlaceholderData } = useTrips({
    from: day,
    to: day,
    search: settledSearch,
    page: '1',
  });
  const { items = [], total = 0 } = data ?? {};

  return (
    <Box
      icon={ListChecks}
      title={t('boxes.TRIPS')}
      count={data === undefined ? undefined : total}
      aside={
        <div className="flex flex-wrap items-center gap-2">
          <div className="border-line flex overflow-hidden rounded-lg border">
            {(['today', 'tomorrow'] as const).map((name, index) => {
              const its = addDays(format.today, index);
              return (
                <button
                  key={name}
                  type="button"
                  aria-pressed={day === its}
                  className={classes(
                    'min-h-9 px-3 font-medium transition-colors',
                    index > 0 && 'border-line border-l',
                    day === its ? 'bg-accent-soft text-accent' : 'hover:bg-canvas',
                  )}
                  onClick={() => onDay(its)}
                >
                  {trips(`periods.${name}`)}
                </button>
              );
            })}
          </div>
          <div className="w-38">
            <Input
              type="date"
              aria-label={t('day')}
              className="min-h-9"
              value={day}
              onChange={({ target }) => {
                if (target.value !== '') {
                  onDay(target.value);
                }
              }}
            />
          </div>
          <div className="w-46">
            <Input
              type="search"
              aria-label={t('searchTrips')}
              placeholder={t('searchTrips')}
              className="min-h-9"
              value={search}
              onChange={({ target }) => setSearch(target.value)}
            />
          </div>
        </div>
      }
    >
      {error !== null && (
        <div className="p-4">
          <Notice tone="danger">{errorText(error)}</Notice>
        </div>
      )}
      {isPending && <Skeleton />}
      {data !== undefined && items.length === 0 && (
        <EmptyState title={t(settledSearch === '' ? 'noTrips' : 'nothingFound')} />
      )}
      {items.length > 0 && (
        <ul
          className={classes(
            'divide-line max-h-112 divide-y overflow-y-auto',
            isPlaceholderData && 'opacity-70',
          )}
        >
          {items.map((trip) => (
            <li
              key={trip.id}
              className="hover:bg-canvas/60 relative flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3"
            >
              <span className="min-w-18 font-medium tabular-nums">
                {trip.pickupAt === null ? trips('noTime') : format.time(trip.pickupAt)}
              </span>
              <div className="min-w-0 flex-1 basis-40">
                <Link
                  href={`/${company.slug}/trips?open=${trip.id}`}
                  prefetch={false}
                  className="font-medium after:absolute after:inset-0"
                >
                  {trip.memberName}
                </Link>
                <p className="text-muted truncate">
                  {`${placeOf(trip.pickupLabel, trip.pickupAddress)} → ${placeOf(trip.dropoffLabel, trip.dropoffAddress)}`}
                </p>
              </div>
              <div className="flex flex-col items-end gap-1">
                <TripStatusBadge status={trip.status} />
                <span className="text-muted text-xs">
                  {trip.runName ?? (trip.isOutside ? trips('outside.short') : trips('noRun'))}
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}
      {total > items.length && (
        <p className="border-line border-t px-5 py-3">
          <Link href={`/${company.slug}/trips`} className="link">
            {t('moreTrips', { count: total - items.length })}
          </Link>
        </p>
      )}
    </Box>
  );
}
