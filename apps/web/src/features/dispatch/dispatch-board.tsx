'use client';

import { boardSchema, type Board, type BoardRun, type Trip } from '@armoosa/contracts';
import { isFinished, isLate, isMyWork, nextSteps, type TripStatus } from '@armoosa/domain';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import {
  ArrowLeftRight,
  CalendarPlus,
  ChevronLeft,
  ChevronRight,
  GripVertical,
  ListChecks,
  MessageSquare,
  Plus,
  RefreshCw,
  Siren,
  TriangleAlert,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { z } from 'zod';
import { Button, buttonClasses } from '@/components/button';
import { classes } from '@/components/classes';
import { Badge, EmptyState, Notice, Skeleton } from '@/components/feedback';
import { Checkbox, Input, Select } from '@/components/field';
import { Page, Panel } from '@/components/layout';
import { useCompany } from '@/features/auth/session';
import { useDispatcherNames, useDispatchers } from '@/features/dispatchers/queries';
import { RecordSheet } from '@/features/records/record-sheet';
import { useAssignTrip, useTripStep } from '@/features/trips/queries';
import { NEW_TRIP, TripSheet } from '@/features/trips/trip-sheet';
import { routeOf, TripStatusBadge } from '@/features/trips/trip-status';
import { api } from '@/lib/api-client';
import { addDays, useFormat } from '@/lib/format';
import { useErrorText } from '@/lib/use-error-text';
import { AssignMany } from './assign-many';
import { ChangeRun } from './change-run';
import { ReportProblem } from './report-problem';
import { RunPosition } from './run-position';
import { RunProblems } from './run-problems';
import { DropPanel, TripDragArea, useTripDrag } from './trip-drag';

/** Until live updates exist, the board asks for news by itself. */
const REFRESH_MS = 15_000;

const takesMore = ({ status }: BoardRun) => status === 'PLANNED' || status === 'ACTIVE';

export function DispatchBoard() {
  const t = useTranslations('dispatch');
  const trips = useTranslations('trips');
  const records = useTranslations('records');
  const errorText = useErrorText();
  const format = useFormat();
  const { can, path, user } = useCompany();
  const dispatchers = useDispatchers();
  const pathname = usePathname();
  const router = useRouter();
  const params = useSearchParams();
  const asked = z.iso.date().safeParse(params.get('date'));
  const day = asked.success ? asked.data : format.today;
  const opened = params.get('open');
  const onlyMine = params.get('mine') === '1';
  const url = path('board');
  const mayView = can('dispatch:view');

  const [assigning, setAssigning] = useState(false);
  /** The suggested name of the run that is being planned. */
  const [newRun, setNewRun] = useState<string | null>(null);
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

  const address = (next: { date?: string; open?: string; mine?: string }) =>
    `${pathname}?${new URLSearchParams({ date: day, ...(onlyMine && { mine: '1' }), ...next }).toString()}`;

  // Somebody who lost access to dispatch cannot look after anything, so their work is nobody's.
  const working = (ids: readonly string[]) =>
    ids.filter((id) => dispatchers.data?.find(({ userId }) => userId === id)?.canDispatch);
  const isMine = (trip: Trip) => !onlyMine || isMyWork(working(trip.dispatcherIds), [], user.id);
  const runs = (board.data?.runs ?? []).filter(
    ({ dispatcherIds, trips: own }) =>
      !onlyMine ||
      isMyWork([], working(dispatcherIds), user.id) ||
      own.some((trip) => trip.dispatcherIds.includes(user.id)),
  );
  const unassigned = (board.data?.unassigned ?? []).filter((trip) => isMine(trip));
  const openRuns = (board.data?.runs ?? []).filter(takesMore);
  const troubled = runs.filter(({ problems }) => problems.length > 0);
  /** A name can be used once a day. */
  const newRunName = () => {
    const name = t('newRunName', { day: format.day(day) });
    const used = new Set(board.data?.runs.map((run) => run.name));
    return (
      [name, ...Array.from(used, (_, index) => `${name} (${index + 2})`)].find(
        (one) => !used.has(one),
      ) ?? name
    );
  };
  const hrefOf = (id: string) => address({ open: id });
  const tripCount =
    runs.reduce((sum, run) => sum + run.trips.length, 0) +
    unassigned.length +
    (board.data?.willCalls.length ?? 0);

  return (
    <Page
      title={t('title')}
      text={format.day(day)}
      toolbar={
        <>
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
          {board.dataUpdatedAt > 0 && (
            <span className="text-muted flex items-center gap-1 px-1">
              {t('updated', { time: format.time(new Date(board.dataUpdatedAt).toISOString()) })}
              <Button
                variant="quiet"
                iconOnly
                aria-label={t('refresh')}
                busy={board.isFetching}
                onClick={() => void board.refetch()}
              >
                <RefreshCw
                  aria-hidden
                  className={classes('size-4', board.isFetching && 'animate-spin')}
                />
              </Button>
            </span>
          )}
          {board.data !== undefined && (
            <span className="text-muted">
              {`${t('runCount', { count: runs.length })} · ${t('trips', { count: tripCount })}`}
            </span>
          )}
        </>
      }
      actions={
        <>
          {can('runs:edit') && (
            <Button onClick={() => setNewRun(newRunName())}>
              <CalendarPlus aria-hidden className="size-4" />
              {t('planRun')}
            </Button>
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
        </>
      }
    >
      <Checkbox
        className="-mt-2 self-start"
        label={
          <>
            {t('onlyMine')}
            <span className="text-muted">{` · ${t('onlyMineText')}`}</span>
          </>
        }
        checked={onlyMine}
        onChange={({ target }) =>
          router.replace(address({ mine: target.checked ? '1' : '0' }), { scroll: false })
        }
      />
      {board.isError && <Notice tone="danger">{errorText(board.error)}</Notice>}
      {board.isPending && <Skeleton />}
      {board.data !== undefined && (
        <TripDragArea>
          {troubled.length > 0 && (
            <Notice tone="danger">
              <span className="font-semibold">{t('problems')}</span>{' '}
              {troubled.map(({ id, name }, index) => (
                <span key={id}>
                  {index > 0 && ', '}
                  <a href={`#run-${id}`} className="underline">
                    {name}
                  </a>
                </span>
              ))}
            </Notice>
          )}
          <div className="flex flex-col gap-5 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(18rem,24rem)] lg:items-start">
            {/* The queues are what a dispatcher looks at first on a phone. */}
            <div className="flex flex-col gap-5 lg:sticky lg:top-18 lg:order-2">
              <Queue
                title={t('unassigned')}
                takesTrips={can('dispatch:edit')}
                empty={t('noUnassigned')}
                trips={unassigned}
                action={
                  can('dispatch:edit') &&
                  unassigned.length > 1 &&
                  openRuns.length > 0 && (
                    <Button onClick={() => setAssigning(true)}>
                      <ListChecks aria-hidden className="size-4" />
                      {t('many.open')}
                    </Button>
                  )
                }
              >
                {(trip) => (
                  <TripRow key={trip.id} trip={trip} board={board.data} href={hrefOf(trip.id)} />
                )}
              </Queue>
              <Queue
                title={t('willCalls')}
                empty={t('noWillCalls')}
                trips={board.data.willCalls.filter((trip) => isMine(trip))}
              >
                {(trip) => (
                  <TripRow key={trip.id} trip={trip} board={board.data} href={hrefOf(trip.id)} />
                )}
              </Queue>
            </div>
            <section aria-labelledby="board-runs" className="flex min-w-0 flex-col gap-4">
              <h2 id="board-runs" className="sr-only">
                {t('runs')}
              </h2>
              {runs.length === 0 ? (
                <Panel>
                  <EmptyState
                    title={t(board.data.runs.length > 0 ? 'noRunsOfMine' : 'noRuns')}
                    text={t(board.data.runs.length > 0 ? 'noRunsOfMineText' : 'noRunsText')}
                  />
                </Panel>
              ) : (
                runs.map((run) => (
                  <div key={run.id} id={`run-${run.id}`} className="scroll-mt-18">
                    <RunCard run={run} board={board.data} hrefOf={hrefOf} />
                  </div>
                ))
              )}
            </section>
          </div>
        </TripDragArea>
      )}
      {assigning && (
        <AssignMany
          key={day}
          day={day}
          trips={unassigned}
          runs={openRuns}
          onClose={() => setAssigning(false)}
        />
      )}
      {newRun !== null && (
        <RecordSheet
          kind="runs"
          id={null}
          newTitle={t('planRun')}
          starts={{ name: newRun, serviceDate: day }}
          onClose={() => setNewRun(null)}
        />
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
  readonly action?: ReactNode;
  readonly children: (trip: Trip) => ReactNode;
}

function Queue({ title, empty, trips, takesTrips = false, action, children }: QueueProps) {
  return (
    <DropPanel runId={null} enabled={takesTrips}>
      <header className="border-line flex min-h-13 flex-wrap items-center gap-x-4 gap-y-2 border-b px-4 py-2 font-semibold">
        <h2 className="mr-auto">{title}</h2>
        {action}
        <span className="text-muted tabular-nums">{trips.length}</span>
      </header>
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
  const problems = useTranslations('problems');
  const records = useTranslations('records');
  const format = useFormat();
  const { company, can } = useCompany();
  const namesOf = useDispatcherNames();
  const responsible = namesOf(run.dispatcherIds);
  const [changing, setChanging] = useState(false);
  const [reporting, setReporting] = useState(false);
  const onBoard = run.trips.filter(({ status }) => status === 'ON_BOARD').length;
  const isOpen = takesMore(run);
  const now = new Date();
  // A run often has the name of its unit.
  const unit = run.unitNumber === null ? '' : t('unit', { number: run.unitNumber });
  const next = run.trips.find(
    ({ status, pickupAt }) =>
      pickupAt !== null && ['ASSIGNED', 'EN_ROUTE', 'ARRIVED'].includes(status),
  );
  const late = run.trips.filter(({ status, pickupUntil }) =>
    isLate(
      { status, pickupUntil: pickupUntil === null ? null : new Date(pickupUntil) },
      board.onTimeToleranceMinutes,
      now,
    ),
  ).length;

  return (
    <DropPanel runId={run.id} enabled={can('dispatch:edit') && isOpen}>
      <header className="border-line bg-canvas/40 flex flex-col gap-2 border-b px-4 py-3">
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
          <div className="min-w-0">
            <h3 className="flex items-center gap-2 text-base font-semibold">
              <span
                aria-hidden
                className={classes(
                  'size-2.5 shrink-0 rounded-xs',
                  run.status === 'ACTIVE' ? 'bg-good' : isOpen ? 'bg-accent' : 'bg-muted',
                )}
              />
              {can('runs:view') ? (
                <Link href={`/${company.slug}/runs?open=${run.id}`} className="hover:underline">
                  {run.name}
                </Link>
              ) : (
                run.name
              )}
            </h3>
            <p className="text-muted pl-4.5 text-xs">
              {[
                ...(unit === '' || unit === run.name ? [] : [unit]),
                run.driverName ?? t('noDriver'),
                run.vehicleName ?? t('noVehicle'),
              ].join(' · ')}
            </p>
          </div>
          <span className="text-muted tabular-nums">
            {t('hours', {
              from: format.clockTime(run.startTime),
              to: format.clockTime(run.endTime),
            })}
            {run.breaks.length > 0 && (
              <span className="block text-xs">
                {records('breaks.list', {
                  count: run.breaks.length,
                  times: format.breaks(run.startTime, run.breaks),
                })}
              </span>
            )}
          </span>
        </div>
        {changing && <ChangeRun run={run} onClose={() => setChanging(false)} />}
        {reporting && <ReportProblem run={run} onClose={() => setReporting(false)} />}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pl-4.5">
          <span className="text-muted">
            {`${t('onBoard', { count: onBoard })} · ${t('trips', { count: run.trips.length })}`}
          </span>
          {run.warnings.map((warning) => (
            <Badge key={warning} tone="warning">
              <TriangleAlert aria-hidden className="mr-1 inline size-3 align-[-1px]" />
              {t(`warnings.${warning as 'no_driver'}`)}
            </Badge>
          ))}
          <dl className="flex gap-5 text-center">
            <div className="flex flex-col-reverse">
              <dt className="text-muted text-[0.6875rem] font-semibold tracking-wider uppercase">
                {t('next')}
              </dt>
              <dd className="font-semibold tabular-nums">
                {next?.pickupAt == null ? '–' : format.time(next.pickupAt)}
              </dd>
            </div>
            <div className="flex flex-col-reverse">
              <dt className="text-muted text-[0.6875rem] font-semibold tracking-wider uppercase">
                {t('late')}
              </dt>
              <dd className={classes('font-semibold tabular-nums', late > 0 && 'text-danger')}>
                {late === 0 ? '–' : late}
              </dd>
            </div>
          </dl>
          {can('dispatch:edit') && isOpen && (
            <span className="ml-auto flex gap-1">
              <Button
                variant="quiet"
                iconOnly
                title={t('change.open')}
                aria-label={t('change.open')}
                onClick={() => setChanging(true)}
              >
                <ArrowLeftRight aria-hidden className="size-4" />
              </Button>
              <Button
                variant="quiet"
                iconOnly
                title={problems('open')}
                aria-label={problems('open')}
                onClick={() => setReporting(true)}
              >
                <Siren aria-hidden className="size-4" />
              </Button>
              {run.driverId !== null && (
                <Link
                  href={`/${company.slug}/messages?driver=${run.driverId}`}
                  title={t('message')}
                  aria-label={t('message')}
                  className={buttonClasses('quiet', 'min-h-9 w-9 shrink-0')}
                >
                  <MessageSquare aria-hidden className="size-4" />
                </Link>
              )}
            </span>
          )}
        </div>
        {responsible !== '' && (
          <p className="text-muted pl-4.5">{t('responsible', { names: responsible })}</p>
        )}
        {run.unread !== null && (
          <p className="pl-4.5">
            <Badge tone={run.unread.readAt === null ? 'neutral' : 'warning'}>
              {run.unread.readAt === null
                ? t('planNotRead')
                : t('changeNotRead', { time: format.time(run.unread.readAt) })}
            </Badge>
          </p>
        )}
        {run.shift !== null && (
          <div className="pl-4.5">
            <RunPosition shift={run.shift} />
          </div>
        )}
        <RunProblems run={run} />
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
  const ownDispatchers = useDispatcherNames()(trip.dispatcherIds);

  const mayDispatch = can('dispatch:edit');
  const next = nextSteps(trip.status)[0];
  const error = assign.error ?? step.error;
  const late = isLate(
    { status: trip.status, pickupUntil: trip.pickupUntil ? new Date(trip.pickupUntil) : null },
    board.onTimeToleranceMinutes,
    new Date(),
  );
  const openRuns = board.runs.filter(takesMore);
  const canMove = trip.status === 'SCHEDULED' || trip.status === 'ASSIGNED';
  const drag = useTripDrag(trip, mayDispatch && canMove);
  const canStep =
    next !== undefined && next !== 'CANCELLED' && next !== 'SCHEDULED' && !isFinished(trip.status);

  return (
    <li {...drag} className="hover:bg-hover/50 relative flex flex-col gap-2 px-4 py-3">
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
          <p className="text-muted">{routeOf(trip).join(' → ')}</p>
          {ownDispatchers !== '' && (
            <p className="text-muted">{t('responsible', { names: ownDispatchers })}</p>
          )}
          {trip.memberAlert !== null && <p className="text-warning">{trip.memberAlert}</p>}
        </div>
        <span className="flex gap-1.5">
          {late && <Badge tone="danger">{trips('late')}</Badge>}
          <TripStatusBadge status={trip.status} />
        </span>
      </div>
      {mayDispatch && (canMove || canStep || trip.status === 'WILL_CALL') && (
        // Above the link that covers the row.
        <div className="relative z-10 flex flex-wrap items-center justify-end gap-2 self-stretch">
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
          {trip.status === 'WILL_CALL' && (
            // The time is asked in the opened trip.
            <Link
              href={href}
              scroll={false}
              prefetch={false}
              className={buttonClasses('secondary', 'min-h-9 px-3.5')}
            >
              {t('ready')}
            </Link>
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
