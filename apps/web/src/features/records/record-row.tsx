'use client';

import { recordDefinition, type RecordItem, type RecordKind } from '@armoosa/contracts';
import {
  CalendarSync,
  CalendarX2,
  Gauge,
  History,
  Pencil,
  Trash2,
  UserRoundCog,
  type LucideIcon,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { ChoiceCell, type RowChoice } from '@/components/row-choice';
import { ACTIONS_CELL, rowButton, RowMenu, RowMenuLink } from '@/components/row-menu';
import { useCompany } from '@/features/auth/session';

/** What can be done with one record besides changing it. The address can open it directly. */
export const TASKS = ['cancelTrips', 'updateRuns', 'dispatchers', 'odometer', 'delete'] as const;
export type Task = (typeof TASKS)[number];
export const TASK_ICONS: Readonly<Record<Task, LucideIcon>> = {
  cancelTrips: CalendarX2,
  updateRuns: CalendarSync,
  dispatchers: UserRoundCog,
  odometer: Gauge,
  delete: Trash2,
};

export function useTasks(kind: RecordKind) {
  const { can } = useCompany();
  const records = useTranslations('records');
  const schedules = useTranslations('schedules');
  const dispatchers = useTranslations('dispatchers');
  const odometer = useTranslations('odometer');
  const offered: Readonly<Record<Task, boolean>> = {
    cancelTrips: kind === 'standingOrders' && can('schedules:edit'),
    updateRuns: kind === 'runSchedules' && can('schedules:edit'),
    dispatchers: kind === 'drivers' && can('dispatcherAssignment:edit'),
    odometer: kind === 'vehicles',
    delete: can(`${recordDefinition(kind).area}:delete` as never),
  };
  const names: Readonly<Record<Task, string>> = {
    cancelTrips: schedules('cancelTrips.open'),
    updateRuns: schedules('updateRuns.open'),
    dispatchers: dispatchers('title'),
    odometer: odometer('title'),
    delete: records('delete'),
  };
  return { tasks: TASKS.filter((task) => offered[task]), names };
}

export interface Column {
  readonly name: string;
  readonly label: string;
  readonly show: (item: RecordItem, names: Names) => ReactNode;
}
type Names = Readonly<Record<string, string>>;

interface RecordRowProps {
  readonly kind: RecordKind;
  readonly item: RecordItem;
  readonly names: Names;
  readonly columns: readonly Column[];
  /** The column of checkboxes, when the list has one. */
  readonly choice: RowChoice<{ id: string }> | undefined;
  readonly hrefOf: (id: string, task?: Task) => string;
  readonly mayEdit: boolean;
  /** Belongs to the row above. */
  readonly isInner?: boolean;
}

export function RecordRow(props: RecordRowProps) {
  const { kind, item, names, columns, choice, hrefOf, mayEdit, isInner = false } = props;
  const t = useTranslations('records');
  const { tasks, names: taskNames } = useTasks(kind);
  return (
    <tr className="hover:bg-hover/50 relative">
      {choice !== undefined && (
        <ChoiceCell
          choice={choice}
          ids={kind === 'runs' && item.status !== 'PLANNED' ? [] : [item.id]}
          name={[item.name, item.firstName, item.lastName]
            .filter((part) => typeof part === 'string')
            .join(' ')}
        />
      )}
      {columns.map(({ name, label, show }, index) => (
        <td
          key={name}
          data-label={label}
          className={
            isInner && index === 0 ? 'text-muted md:pl-12! md:whitespace-nowrap' : undefined
          }
        >
          {index === 0 ? (
            // The link covers the whole row, so the row is easy to hit.
            <Link
              href={hrefOf(item.id)}
              scroll={false}
              prefetch={false}
              className="after:absolute after:inset-0"
            >
              {show(item, names)}
            </Link>
          ) : (
            show(item, names)
          )}
        </td>
      ))}
      <td data-label={t('actions')} className={ACTIONS_CELL}>
        <span className="relative z-1 flex justify-end">
          {tasks.includes('odometer') && (
            <Link
              href={hrefOf(item.id, 'odometer')}
              scroll={false}
              prefetch={false}
              title={taskNames.odometer}
              aria-label={taskNames.odometer}
              className={rowButton}
            >
              <History aria-hidden className="size-4" />
            </Link>
          )}
          <Link
            href={hrefOf(item.id)}
            scroll={false}
            prefetch={false}
            title={t(mayEdit ? 'edit' : 'open')}
            aria-label={t(mayEdit ? 'edit' : 'open')}
            className={rowButton}
          >
            <Pencil aria-hidden className="size-4" />
          </Link>
          {tasks.length > 0 && (
            <RowMenu label={t('more')}>
              <RowMenuLink href={hrefOf(item.id)} icon={Pencil}>
                {t(mayEdit ? 'edit' : 'open')}
              </RowMenuLink>
              {tasks.map((task) => (
                <RowMenuLink
                  key={task}
                  href={hrefOf(item.id, task)}
                  icon={TASK_ICONS[task]}
                  isDanger={task === 'delete'}
                >
                  {taskNames[task]}
                </RowMenuLink>
              ))}
            </RowMenu>
          )}
        </span>
      </td>
    </tr>
  );
}
