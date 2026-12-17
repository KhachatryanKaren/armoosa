'use client';

import { boardSchema, type Board, type BoardRun, type Trip } from '@armoosa/contracts';
import { isFinished, isLate, isMyWork, nextSteps, type TripStatus } from '@armoosa/domain';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import {
  ArrowLeftRight,
  ChevronLeft,
  ChevronRight,
  GripVertical,
  ListChecks,
  MessageSquare,
  Plus,
  Siren,
  TriangleAlert,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { z } from 'zod';
import { Button, buttonClasses } from '@/components/button';
import { Badge, EmptyState, Notice, Skeleton } from '@/components/feedback';
import { Checkbox, Input, Select } from '@/components/field';
import { Page, Panel } from '@/components/layout';
import { useCompany } from '@/features/auth/session';
import { useDispatcherNames, useDispatchers } from '@/features/dispatchers/queries';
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
  const { can, path, company, user } = useCompany();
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
      <Checkbox
        className="self-start"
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
          <div className="grid items-start gap-5 xl:grid-cols-2">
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
          <section className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-lg font-semibold">{t('runs')}</h2>
              {can('runs:edit') && (
                <Link href={addRun} className="link">
                  {t('addRun')}
                </Link>
              )}
            </div>
            {runs.length === 0 ? (
              <Panel>
                <EmptyState
                  title={t(board.data.runs.length > 0 ? 'noRunsOfMine' : 'noRuns')}
                  text={t(board.data.runs.length > 0 ? 'noRunsOfMineText' : 'noRunsText')}
                />
              </Panel>
            ) : (
              <div className="grid items-start gap-5 xl:grid-cols-2">
                {runs.map((run) => (
                  <div key={run.id} id={`run-${run.id}`} className="scroll-mt-4">
                    <RunCard run={run} board={board.data} hrefOf={hrefOf} />
                  </div>
                ))}
              </div>
            )}
          </section>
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
  const format = useFormat();
  const { company, can } = useCompany();
  const namesOf = useDispatcherNames();
  const responsible = namesOf(run.dispatcherIds);
  const [changing, setChanging] = useState(false);
  const [reporting, setReporting] = useState(false);
  const onBoard = run.trips.filter(({ status }) => status === 'ON_BOARD').length;
  const isOpen = takesMore(run);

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
        {reporting && <ReportProblem run={run} onClose={() => setReporting(false)} />}
        <p className="text-muted">
          {[
            ...(run.unitNumber === null ? [] : [t('unit', { number: run.unitNumber })]),
            run.driverName ?? t('noDriver'),
            run.vehicleName ?? t('noVehicle'),
            t('trips', { count: run.trips.length }),
            ...(onBoard > 0 ? [t('onBoard', { count: onBoard })] : []),
          ].join(' · ')}
        </p>
        {responsible !== '' && (
          <p className="text-muted">{t('responsible', { names: responsible })}</p>
        )}
        {run.unread !== null && (
          <p>
            <Badge tone={run.unread.readAt === null ? 'neutral' : 'warning'}>
              {run.unread.readAt === null
                ? t('planNotRead')
                : t('changeNotRead', { time: format.time(run.unread.readAt) })}
            </Badge>
          </p>
        )}
        {run.shift !== null && <RunPosition shift={run.shift} />}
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
        <RunProblems run={run} />
        {can('dispatch:edit') && isOpen && (
          <div className="mt-1 flex flex-wrap gap-2">
            <Button onClick={() => setChanging(true)}>
              <ArrowLeftRight aria-hidden className="size-4" />
              {t('change.open')}
            </Button>
            <Button onClick={() => setReporting(true)}>
              <Siren aria-hidden className="size-4" />
              {problems('open')}
            </Button>
            {run.driverId !== null && (
              <Link
                href={`/${company.slug}/messages?driver=${run.driverId}`}
                className={buttonClasses('secondary', 'min-h-9 px-3.5')}
              >
                <MessageSquare aria-hidden className="size-4" />
                {t('message')}
              </Link>
            )}
          </div>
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
