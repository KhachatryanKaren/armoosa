'use client';

import { boardSchema, type Board, type BoardRun, type Trip } from '@armoosa/contracts';
import { isFinished, isLate, nextSteps, type TripStatus } from '@armoosa/domain';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import {
  ArrowLeftRight,
  ChevronLeft,
  ChevronRight,
  GripVertical,
  Plus,
  TriangleAlert,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { z } from 'zod';
import { Button } from '@/components/button';
import { Badge, EmptyState, Notice, Skeleton } from '@/components/feedback';
import { Input, Select } from '@/components/field';
import { Page, Panel } from '@/components/layout';
import { useCompany } from '@/features/auth/session';
import { useAssignTrip, useTripStep } from '@/features/trips/queries';
import { NEW_TRIP, TripSheet } from '@/features/trips/trip-sheet';
import { placeOf, TripStatusBadge } from '@/features/trips/trip-status';
import { api } from '@/lib/api-client';
import { addDays, useFormat } from '@/lib/format';
import { useErrorText } from '@/lib/use-error-text';
import { ChangeRun } from './change-run';
import { DropPanel, TripDragArea, useTripDrag } from './trip-drag';

/** Until live updates exist, the board asks for news by itself. */
const REFRESH_MS = 15_000;

export function DispatchBoard() {
  const t = useTranslations('dispatch');
  const trips = useTranslations('trips');
  const records = useTranslations('records');
  const errorText = useErrorText();
  const format = useFormat();
  const { can, path, company } = useCompany();
  const pathname = usePathname();
  const router = useRouter();
  const params = useSearchParams();
  const asked = z.iso.date().safeParse(params.get('date'));
  const day = asked.success ? asked.data : format.today;
  const opened = params.get('open');
  const url = path('board');
  const mayView = can('dispatch:view');

  const board = useQuery({
    queryKey: [url, day],
    enabled: mayView,
    queryFn: () => api.get(`${url}?date=${day}`, boardSchema),
    refetchInterval: REFRESH_MS,
    placeholderData: keepPreviousData,
  });

  if (!mayView) {
    return <EmptyState title={records('noAccessTitle')} text={records('noAccessText')} />;
  }

  const address = (next: { date?: string; open?: string }) =>
    `${pathname}?${new URLSearchParams({ date: day, ...next }).toString()}`;
  const addRun = `/${company.slug}/runs?open=new`;
  const hrefOf = (id: string) => address({ open: id });

  return (
    <Page
      title={t('title')}
      text={format.day(day)}
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <Button
            iconOnly
            aria-label={t('previousDay')}
            onClick={() => router.push(address({ date: addDays(day, -1) }))}
          >
            <ChevronLeft aria-hidden className="size-4" />
          </Button>
          <div className="w-40">
            <Input
              type="date"
              aria-label={t('date')}
              value={day}
              onChange={(event) => {
                if (event.target.value !== '') {
                  router.push(address({ date: event.target.value }));
                }
              }}
            />
          </div>
          <Button
            iconOnly
            aria-label={t('nextDay')}
            onClick={() => router.push(address({ date: addDays(day, 1) }))}
          >
            <ChevronRight aria-hidden className="size-4" />
          </Button>
          {day !== format.today && (
            <Button onClick={() => router.push(pathname)}>{t('today')}</Button>
          )}
          {can('trips:edit') && (
            <Button
              variant="primary"
              onClick={() => router.push(hrefOf(NEW_TRIP), { scroll: false })}
            >
              <Plus aria-hidden className="size-4" />
              {trips('add')}
            </Button>
          )}
        </div>
      }
    >
      {board.isError && <Notice tone="danger">{errorText(board.error)}</Notice>}
      {board.isPending && <Skeleton />}
      {board.data !== undefined && (
        <TripDragArea>
          <div className="grid items-start gap-5 xl:grid-cols-2">
            <Queue
              title={t('unassigned')}
              takesTrips={can('dispatch:edit')}
              empty={t('noUnassigned')}
              trips={board.data.unassigned}
            >
              {(trip) => (
                <TripRow key={trip.id} trip={trip} board={board.data} href={hrefOf(trip.id)} />
              )}
            </Queue>
            <Queue title={t('willCalls')} empty={t('noWillCalls')} trips={board.data.willCalls}>
              {(trip) => (
                <TripRow key={trip.id} trip={trip} board={board.data} href={hrefOf(trip.id)} />
              )}
            </Queue>
          </div>
          <section className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-lg font-semibold">{t('runs')}</h2>
              {can('runs:edit') && (
                <Link href={addRun} className="text-accent font-medium hover:underline">
                  {t('addRun')}
                </Link>
              )}
            </div>
            {board.data.runs.length === 0 ? (
              <Panel>
                <EmptyState title={t('noRuns')} text={t('noRunsText')} />
              </Panel>
            ) : (
              <div className="grid items-start gap-5 xl:grid-cols-2">
                {board.data.runs.map((run) => (
                  <RunCard key={run.id} run={run} board={board.data} hrefOf={hrefOf} />
                ))}
              </div>
            )}
          </section>
        </TripDragArea>
      )}
      {opened !== null && (
        <TripSheet
          key={opened}
          id={opened === NEW_TRIP ? null : opened}
          day={day}
          onClose={() => router.push(address({}), { scroll: false })}
        />
      )}
    </Page>
  );
}

interface QueueProps {
  readonly title: string;
  readonly empty: string;
  readonly trips: readonly Trip[];
  /** Whether a trip dropped here is taken off its run. */
  readonly takesTrips?: boolean;
  readonly children: (trip: Trip) => ReactNode;
}

function Queue({ title, empty, trips, takesTrips = false, children }: QueueProps) {
  return (
    <DropPanel runId={null} enabled={takesTrips}>
      <h2 className="border-line flex items-center justify-between border-b px-4 py-3 font-semibold">
        {title}
        <span className="text-muted tabular-nums">{trips.length}</span>
      </h2>
      {trips.length === 0 ? (
        <p className="text-muted px-4 py-5">{empty}</p>
      ) : (
        <ul className="divide-line divide-y">{trips.map(children)}</ul>
      )}
    </DropPanel>
  );
}

interface RunCardProps {
  readonly run: BoardRun;
  readonly board: Board;
  readonly hrefOf: (id: string) => string;
}

function RunCard({ run, board, hrefOf }: RunCardProps) {
  const t = useTranslations('dispatch');
  const format = useFormat();
  const { company, can } = useCompany();
  const [changing, setChanging] = useState(false);
  const onBoard = run.trips.filter(({ status }) => status === 'ON_BOARD').length;
  const isOpen = run.status === 'PLANNED' || run.status === 'ACTIVE';

  return (
    <DropPanel runId={run.id} enabled={can('dispatch:edit') && isOpen}>
      <header className="border-line flex flex-col gap-1.5 border-b px-4 py-3">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4">
          <h3 className="font-semibold">
            {can('runs:view') ? (
              <Link href={`/${company.slug}/runs?open=${run.id}`} className="hover:underline">
                {run.name}
              </Link>
            ) : (
              run.name
            )}
          </h3>
          <span className="text-muted tabular-nums">
            {t('hours', {
              from: format.clockTime(run.startTime),
              to: format.clockTime(run.endTime),
            })}
          </span>
        </div>
        {changing && <ChangeRun run={run} onClose={() => setChanging(false)} />}
        <p className="text-muted">
          {[
            ...(run.unitNumber === null ? [] : [t('unit', { number: run.unitNumber })]),
            run.driverName ?? t('noDriver'),
            run.vehicleName ?? t('noVehicle'),
            t('trips', { count: run.trips.length }),
            ...(onBoard > 0 ? [t('onBoard', { count: onBoard })] : []),
          ].join(' · ')}
        </p>
        {run.warnings.length > 0 && (
          <ul className="flex flex-wrap gap-1.5">
            {run.warnings.map((warning) => (
              <li key={warning}>
                <Badge tone="warning">
                  <TriangleAlert aria-hidden className="mr-1 inline size-3 align-[-1px]" />
                  {t(`warnings.${warning as 'no_driver'}`)}
                </Badge>
              </li>
            ))}
          </ul>
        )}
        {can('dispatch:edit') && isOpen && (
          <Button className="mt-1 self-start" onClick={() => setChanging(true)}>
            <ArrowLeftRight aria-hidden className="size-4" />
            {t('change.open')}
          </Button>
        )}
      </header>
      {run.trips.length === 0 ? (
        <p className="text-muted px-4 py-5">{t('noTrips')}</p>
      ) : (
        <ul className="divide-line divide-y">
          {run.trips.map((trip) => (
            <TripRow key={trip.id} trip={trip} board={board} href={hrefOf(trip.id)} />
          ))}
        </ul>
      )}
    </DropPanel>
  );
}

interface TripRowProps {
  readonly trip: Trip;
  readonly board: Board;
  readonly href: string;
}

/** One trip with the single most likely next action. Everything else is in the opened trip. */
function TripRow({ trip, board, href }: TripRowProps) {
  const t = useTranslations('dispatch');
  const trips = useTranslations('trips');
  const errorText = useErrorText();
  const format = useFormat();
  const { can } = useCompany();
  const assign = useAssignTrip();
  const step = useTripStep(trip.id);

  const mayDispatch = can('dispatch:edit');
  const next = nextSteps(trip.status)[0];
  const error = assign.error ?? step.error;
  const late = isLate(
    { status: trip.status, pickupUntil: trip.pickupUntil ? new Date(trip.pickupUntil) : null },
    board.onTimeToleranceMinutes,
    new Date(),
  );
  const openRuns = board.runs.filter(({ status }) => status === 'PLANNED' || status === 'ACTIVE');
  const canMove = trip.status === 'SCHEDULED' || trip.status === 'ASSIGNED';
  const drag = useTripDrag(trip, mayDispatch && canMove);
  const canStep =
    next !== undefined && next !== 'CANCELLED' && next !== 'SCHEDULED' && !isFinished(trip.status);

  return (
    <li {...drag} className="hover:bg-canvas/60 relative flex flex-col gap-2 px-4 py-3">
      {drag.draggable && (
        <GripVertical aria-hidden className="text-muted absolute top-3.5 left-0.5 size-3.5" />
      )}
      <div className="flex flex-wrap items-start gap-x-4 gap-y-1">
        <span className="w-20 shrink-0 font-semibold tabular-nums">
          {trip.pickupAt === null ? '–' : format.time(trip.pickupAt)}
        </span>
        <div className="min-w-44 flex-1">
          <Link
            href={href}
            scroll={false}
            prefetch={false}
            // The row is dragged, not the address of the link.
            draggable={false}
            className="font-medium after:absolute after:inset-0"
          >
            {trip.memberName}
          </Link>
          <span className="text-muted">{` · ${trip.levelOfService}`}</span>
          <p className="text-muted">
            {`${placeOf(trip.pickupLabel, trip.pickupAddress)} → ${placeOf(trip.dropoffLabel, trip.dropoffAddress)}`}
          </p>
          {trip.memberAlert !== null && <p className="text-warning">{trip.memberAlert}</p>}
        </div>
        <span className="flex gap-1.5">
          {late && <Badge tone="danger">{trips('late')}</Badge>}
          <TripStatusBadge status={trip.status} />
        </span>
      </div>
      {mayDispatch && (canMove || canStep) && (
        // Above the link that covers the row.
        <div className="relative z-10 flex flex-wrap items-center justify-end gap-2 self-end">
          {canMove && (
            <Select
              aria-label={t('assign', { name: trip.memberName })}
              className="max-w-52"
              value={trip.runId ?? ''}
              disabled={assign.isPending}
              onChange={(event) =>
                assign.mutate({
                  tripId: trip.id,
                  runId: event.target.value === '' ? null : event.target.value,
                })
              }
            >
              <option value="">{trip.runId === null ? t('chooseRun') : t('takeOff')}</option>
              {openRuns.map((run) => (
                <option key={run.id} value={run.id}>
                  {run.name}
                </option>
              ))}
            </Select>
          )}
          {canStep && (
            <Button
              busy={step.isPending}
              onClick={() => step.mutate({ from: trip.status, to: next })}
            >
              {trips(`step.${next as Exclude<TripStatus, 'WILL_CALL' | 'LATE_CANCEL'>}`)}
            </Button>
          )}
        </div>
      )}
      {error !== null && <Notice tone="danger">{errorText(error)}</Notice>}
    </li>
  );
}
