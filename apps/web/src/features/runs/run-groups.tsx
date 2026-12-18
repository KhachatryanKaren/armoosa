'use client';

import { recordPageSchema, runGroupsSchema, type RunGroup } from '@armoosa/contracts';
import { WEEKDAYS } from '@armoosa/domain';
import { keepPreviousData, useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { ChevronRight, Pencil, Repeat } from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { Button } from '@/components/button';
import { classes } from '@/components/classes';
import { Badge, Notice } from '@/components/feedback';
import { ChoiceCell, type RowChoice } from '@/components/row-choice';
import { ACTIONS_CELL, rowButton } from '@/components/row-menu';
import { useCompany } from '@/features/auth/session';
import { recordQuery, type ListFilter } from '@/features/records/queries';
import { RecordRow, type Column } from '@/features/records/record-row';
import { STATUS_TONES } from '@/features/records/record-value';
import { useRecordText } from '@/features/records/use-record-text';
import { api } from '@/lib/api-client';
import { useFormat } from '@/lib/format';
import { useErrorText } from '@/lib/use-error-text';

/** The runs of schedules, one row for each schedule. */
export function useRunGroups(filter: ListFilter, enabled: boolean) {
  const { path } = useCompany();
  const url = path('runs/groups');
  // The rows do not depend on the page of the other runs.
  const query = recordQuery({ ...filter, page: 1 });
  return useQuery({
    queryKey: [url, 'list', query],
    enabled,
    queryFn: () => api.get(`${url}?${query}`, runGroupsSchema),
    placeholderData: keepPreviousData,
  });
}

interface RunGroupRowsProps {
  readonly group: RunGroup;
  readonly filter: ListFilter;
  readonly columns: readonly Column[];
  readonly choice: RowChoice<{ id: string }> | undefined;
  readonly hrefOf: (id: string) => string;
  readonly scheduleHref: (id: string) => string;
  readonly mayEdit: boolean;
}

/** One row for all runs of a schedule. It opens to show them. */
export function RunGroupRows(props: RunGroupRowsProps) {
  const { group, filter, columns, choice, hrefOf, scheduleHref, mayEdit } = props;
  const t = useTranslations('runList');
  const records = useTranslations('records');
  const { can } = useCompany();
  const [isOpen, setIsOpen] = useState(false);

  return (
    <>
      <tr className="hover:bg-hover/50 relative">
        {choice !== undefined && (
          <ChoiceCell choice={choice} ids={group.plannedIds} name={group.name} />
        )}
        {columns.map(({ name, label }, index) => (
          <td key={name} data-label={label}>
            {index === 0 ? (
              // The button covers the whole row, so the row is easy to hit.
              <button
                type="button"
                aria-expanded={isOpen}
                aria-label={t('show', { name: group.name })}
                className="flex items-center gap-2 text-left after:absolute after:inset-0"
                onClick={() => setIsOpen(!isOpen)}
              >
                <ChevronRight
                  aria-hidden
                  className={classes(
                    'text-muted size-4 shrink-0 transition-transform',
                    isOpen && 'rotate-90',
                  )}
                />
                <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="font-semibold md:whitespace-nowrap">{group.name}</span>
                  <Badge tone="accent">
                    <span className="flex items-center gap-1">
                      <Repeat aria-hidden className="size-3" />
                      {t('recurring')}
                    </span>
                  </Badge>
                </span>
              </button>
            ) : (
              <GroupValue group={group} column={name} />
            )}
          </td>
        ))}
        <td data-label={records('actions')} className={ACTIONS_CELL}>
          {can('schedules:view') && (
            <span className="relative z-1 flex justify-end">
              <Link
                href={scheduleHref(group.id)}
                scroll={false}
                prefetch={false}
                title={t('editSchedule')}
                aria-label={t('editSchedule')}
                className={rowButton}
              >
                <Pencil aria-hidden className="size-4" />
              </Link>
            </span>
          )}
        </td>
      </tr>
      {isOpen && (
        <GroupRuns
          scheduleId={group.id}
          filter={filter}
          width={columns.length + (choice === undefined ? 1 : 2)}
          columns={columns}
          choice={choice}
          hrefOf={hrefOf}
          mayEdit={mayEdit}
        />
      )}
    </>
  );
}

/** What the runs have in common. */
function GroupValue({ group, column }: { readonly group: RunGroup; readonly column: string }) {
  const t = useTranslations('runList');
  const records = useTranslations('records');
  const text = useRecordText();
  const format = useFormat();
  const nothing = <span className="text-muted">–</span>;
  const { weekdays, startTime, endTime, firstDay, lastDay, plannedIds } = group;
  const values: Readonly<Record<string, ReactNode>> = {
    unitId: group.unitName,
    driverId: group.driverName,
    vehicleId: group.vehicleName,
    runDate: (
      <div className="md:whitespace-nowrap">
        {weekdays.length === WEEKDAYS.length
          ? t('everyDay')
          : t('repeats', {
              days: WEEKDAYS.filter((day) => weekdays.includes(day))
                .map(format.weekday)
                .join(' · '),
            })}
        <span className="text-muted block text-xs">{t('count', { count: group.runs })}</span>
        <span className="text-muted block text-xs">
          {firstDay === lastDay
            ? format.day(firstDay)
            : t('period', { from: format.day(firstDay), to: format.day(lastDay) })}
        </span>
      </div>
    ),
    workHours: (
      <span className="whitespace-nowrap tabular-nums">
        {records(endTime <= startTime ? 'hoursOverNight' : 'hours', {
          from: format.clockTime(startTime),
          to: format.clockTime(endTime),
        })}
      </span>
    ),
    status:
      plannedIds.length > 0 ? (
        <Badge>{t('planned', { count: plannedIds.length })}</Badge>
      ) : (
        group.status !== null && (
          <Badge tone={STATUS_TONES[group.status] ?? 'neutral'}>{text.choice(group.status)}</Badge>
        )
      ),
  };
  if (group.differs.some((name) => name === column)) {
    return <span className="text-muted">{t('differs')}</span>;
  }
  return values[column] || nothing;
}

interface GroupRunsProps extends Pick<
  RunGroupRowsProps,
  'filter' | 'columns' | 'choice' | 'hrefOf' | 'mayEdit'
> {
  readonly scheduleId: string;
  /** How many cells a row has. */
  readonly width: number;
}

function GroupRuns(props: GroupRunsProps) {
  const { scheduleId, filter, width, columns, choice, hrefOf, mayEdit } = props;
  const t = useTranslations('runList');
  const errorText = useErrorText();
  const { path } = useCompany();
  const url = path('records/runs');
  const query = (page: number) => recordQuery({ ...filter, page, runScheduleId: scheduleId });
  const runs = useInfiniteQuery({
    queryKey: [url, 'list', 'group', query(1)],
    initialPageParam: 1,
    queryFn: ({ pageParam }) => api.get(`${url}?${query(pageParam)}`, recordPageSchema),
    getNextPageParam: ({ total, pageSize }, _pages, page) =>
      page * pageSize < total ? page + 1 : undefined,
    placeholderData: keepPreviousData,
  });

  return (
    <>
      {runs.data?.pages.flatMap(({ items, names }) =>
        items.map((item) => (
          <RecordRow
            key={item.id}
            kind="runs"
            isInner
            item={item}
            names={names}
            columns={columns}
            choice={choice}
            hrefOf={hrefOf}
            mayEdit={mayEdit}
          />
        )),
      )}
      {(runs.isPending || runs.isError || runs.hasNextPage) && (
        <tr>
          <td colSpan={width}>
            {runs.isPending && (
              <span aria-hidden className="bg-line/60 block h-5 w-full animate-pulse rounded" />
            )}
            {runs.isError && <Notice tone="danger">{errorText(runs.error)}</Notice>}
            {runs.hasNextPage && (
              <Button busy={runs.isFetchingNextPage} onClick={() => void runs.fetchNextPage()}>
                {t('more')}
              </Button>
            )}
          </td>
        </tr>
      )}
    </>
  );
}
