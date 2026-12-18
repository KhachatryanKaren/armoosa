'use client';

import {
  isImportKind,
  RECORD_PERIODS,
  recordDefinition,
  retiredStatusOf,
  type RecordItem,
  type RecordKind,
  type RecordPeriod,
} from '@armoosa/contracts';
import {
  CalendarDays,
  CalendarSync,
  CalendarX2,
  Gauge,
  History,
  Pencil,
  Plus,
  SearchX,
  Trash2,
  UserRoundCog,
  type LucideIcon,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { z } from 'zod';
import { Button, buttonClasses } from '@/components/button';
import { classes } from '@/components/classes';
import { EmptyState, Notice, Skeleton } from '@/components/feedback';
import { SearchInput, Select, Switch } from '@/components/field';
import { Page } from '@/components/layout';
import { ACTIONS_CELL, rowButton, RowMenu, RowMenuLink } from '@/components/row-menu';
import { ChoiceCell, ChoiceHead, useRowChoice } from '@/components/row-choice';
import { Sheet } from '@/components/sheet';
import { Pager, TablePanel } from '@/components/table-panel';
import { useCompany } from '@/features/auth/session';
import { DriverDispatchers } from '@/features/dispatchers/dispatcher-form';
import { ImportRecords } from '@/features/import/import-records';
import { CancelPlanned } from '@/features/schedules/cancel-planned';
import { CreatePlanned, isPlanKind } from '@/features/schedules/create-planned';
import { UpdateRuns, useHasDifferences } from '@/features/schedules/update-runs';
import { PAGE_ICONS } from '@/features/shell/page-icons';
import { OdometerHistory } from '@/features/vehicles/odometer-history';
import { useDebounced } from '@/lib/use-debounced';
import { useErrorText } from '@/lib/use-error-text';
import { DriverChoice, useCanChooseDrivers } from './driver-choice';
import { fieldsOf, RECORD_FORMS } from './forms';
import { JOINED } from './joined';
import { useRecord, useRecords } from './queries';
import { RecordForm } from './record-form';
import { RecordValue } from './record-value';
import { SECTIONS, viewPermission, type Section } from './sections';
import { useRecordText } from './use-record-text';

const NEW = 'new';

/** What can be done with one record besides changing it. The address can open it directly. */
const TASKS = ['cancelTrips', 'updateRuns', 'dispatchers', 'odometer', 'delete'] as const;
type Task = (typeof TASKS)[number];
const TASK_ICONS: Readonly<Record<Task, LucideIcon>> = {
  cancelTrips: CalendarX2,
  updateRuns: CalendarSync,
  dispatchers: UserRoundCog,
  odometer: Gauge,
  delete: Trash2,
};

function useTasks(kind: RecordKind) {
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

/** The tab and the opened record are in the address, so a page can be shared and reloaded. */
export function RecordsPage({ section }: { section: Section }) {
  const t = useTranslations('records');
  const kinds = useTranslations('recordKinds');
  const navigation = useTranslations('navigation.items');
  const { can } = useCompany();
  const pathname = usePathname();
  const router = useRouter();
  const params = useSearchParams();

  const tabs: readonly RecordKind[] = SECTIONS[section];
  const kind = tabs.find((tab) => tab === params.get('tab')) ?? SECTIONS[section][0];
  const opened = params.get('open');
  const { tasks } = useTasks(kind);
  const task = tasks.find((name) => name === params.get('task')) ?? null;
  const mayEdit = can(`${recordDefinition(kind).area}:edit` as never);

  if (!can(viewPermission(section))) {
    return <EmptyState title={t('noAccessTitle')} text={t('noAccessText')} />;
  }

  const address = (open?: string, what?: Task) => {
    const next = new URLSearchParams({ ...(kind !== tabs[0] && { tab: kind }) });
    if (open !== undefined) {
      next.set('open', open);
    }
    if (what !== undefined) {
      next.set('task', what);
    }
    const query = next.toString();
    return query === '' ? pathname : `${pathname}?${query}`;
  };

  return (
    <Page title={navigation(section)} text={kinds(`${kind}.text`)}>
      {tabs.length > 1 && (
        <nav
          aria-label={navigation(section)}
          className="border-line bg-surface flex max-w-full gap-1 self-start overflow-x-auto rounded-xl border p-1"
        >
          {tabs.map((tab) => (
            <Link
              key={tab}
              href={tab === tabs[0] ? pathname : `${pathname}?tab=${tab}`}
              aria-current={tab === kind ? 'page' : undefined}
              className={classes(
                'rounded-lg px-3 py-1.5 font-semibold whitespace-nowrap transition-colors',
                tab === kind
                  ? 'bg-accent text-accent-ink'
                  : 'text-muted hover:bg-hover hover:text-ink',
              )}
            >
              {kinds(`${tab}.title`)}
            </Link>
          ))}
        </nav>
      )}
      <RecordList
        key={kind}
        section={section}
        kind={kind}
        hrefOf={address}
        mayEdit={mayEdit}
        actions={
          mayEdit && (
            <div className="flex flex-wrap gap-2 lg:ml-auto">
              {isPlanKind(kind) && <CreatePlanned kind={kind} />}
              {isImportKind(kind) && <ImportRecords key={kind} kind={kind} />}
              <Button
                variant="primary"
                onClick={() => router.push(address(NEW), { scroll: false })}
              >
                <Plus aria-hidden className="size-4" />
                {kinds(`${kind}.add`)}
              </Button>
            </div>
          )
        }
      />
      {opened !== null && (
        <RecordSheet
          key={`${kind}-${opened}-${task}`}
          kind={kind}
          id={opened === NEW ? null : opened}
          startsWith={task}
          onClose={() => router.push(address(), { scroll: false })}
        />
      )}
    </Page>
  );
}

interface RecordListProps {
  readonly section: Section;
  readonly kind: RecordKind;
  readonly hrefOf: (id: string, task?: Task) => string;
  readonly mayEdit: boolean;
  /** Buttons at the end of the filters. */
  readonly actions: ReactNode;
}

function RecordList({ section, kind, hrefOf, mayEdit, actions }: RecordListProps) {
  const t = useTranslations('records');
  const kinds = useTranslations('recordKinds');
  const text = useRecordText();
  const errorText = useErrorText();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [showsRetired, setShowsRetired] = useState(false);
  const [page, setPage] = useState(1);
  const settledSearch = useDebounced(search);
  const hasDays = kind === 'runs';
  const [period, setPeriod] = useState<RecordPeriod>(hasDays ? 'UPCOMING' : 'ALL');
  const records = useRecords(kind, {
    search: settledSearch,
    status,
    showsRetired,
    page,
    period,
  });

  const statusSchema = recordDefinition(kind).input.shape.status;
  const statuses = statusSchema instanceof z.ZodEnum ? statusSchema.options : [];
  const retired = retiredStatusOf(kind);
  const specs = [...fieldsOf(kind), ...(RECORD_FORMS[kind].counted ?? [])];
  const { items = [], total = 0, pageSize = 1, hidden = 0, names = {} } = records.data ?? {};
  const columns = RECORD_FORMS[kind].columns.flatMap((name) => {
    const joined = JOINED[name];
    const spec = specs.find((one) => one.name === name);
    if (joined !== undefined) {
      const show = (item: RecordItem) => <joined.Value item={item} />;
      return [{ name, label: text.field(joined.label), show }];
    }
    if (spec === undefined) {
      return [];
    }
    const show = (item: RecordItem) => <RecordValue spec={spec} item={item} names={names} />;
    return [{ name, label: text.field(name), show }];
  });
  const { tasks, names: taskNames } = useTasks(kind);
  const filtered = search !== '' || status !== '' || (hasDays && period !== 'ALL');
  const canChooseDrivers = useCanChooseDrivers();
  const canChoose = kind === 'drivers' && canChooseDrivers;
  const choice = useRowChoice(items);
  const pages = Math.max(1, Math.ceil(total / pageSize));
  // Deleting the last record of the last page leaves that page empty.
  if (records.data !== undefined && !records.isPlaceholderData && page > pages) {
    setPage(pages);
  }

  return (
    <div className="flex flex-1 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <SearchInput
          label={t('search')}
          value={search}
          onChange={(value) => {
            setSearch(value);
            setPage(1);
          }}
        />
        {statuses.length > 0 && (
          <div className="w-52">
            <Select
              aria-label={text.field('status')}
              value={status}
              onChange={(event) => {
                setStatus(event.target.value);
                setPage(1);
              }}
            >
              <option value="">{t('anyStatus')}</option>
              {statuses.map((option) => (
                <option key={option} value={option}>
                  {text.choice(String(option))}
                </option>
              ))}
            </Select>
          </div>
        )}
        {retired !== undefined && status === '' && (
          <label className="flex cursor-pointer items-center gap-2.5 px-1 font-medium">
            <Switch
              checked={showsRetired}
              onChange={(event) => {
                setShowsRetired(event.target.checked);
                setPage(1);
              }}
            />
            {t(`showRetired.${retired}`)}
          </label>
        )}
        {hasDays && (
          <span className="flex items-center gap-2">
            <CalendarDays aria-hidden className="text-muted size-4" />
            <span className="w-48">
              <Select
                aria-label={t('period')}
                value={period}
                onChange={(event) => {
                  setPeriod(event.target.value as RecordPeriod);
                  setPage(1);
                }}
              >
                {RECORD_PERIODS.map((name) => (
                  <option key={name} value={name}>
                    {t(`periods.${name}`)}
                  </option>
                ))}
              </Select>
            </span>
          </span>
        )}
        {actions}
      </div>

      {records.isError && <Notice tone="danger">{errorText(records.error)}</Notice>}
      <TablePanel
        isOld={records.isPlaceholderData}
        footer={
          records.data !== undefined &&
          total > 0 && (
            <Pager
              page={page}
              pageSize={pageSize}
              total={total}
              shown={items.length}
              onPage={setPage}
            />
          )
        }
      >
        {records.isPending && <Skeleton />}
        {records.data !== undefined && total === 0 && (
          <EmptyState
            icon={filtered ? SearchX : PAGE_ICONS[section]}
            title={filtered || hidden > 0 ? t('nothingFound') : kinds(`${kind}.emptyTitle`)}
            text={
              hidden > 0 && retired !== undefined
                ? t(`hidden.${retired}`, { count: hidden })
                : filtered
                  ? t('nothingFoundText')
                  : kinds(`${kind}.emptyText`)
            }
          >
            {mayEdit && !filtered && hidden === 0 && (
              <Link
                href={hrefOf(NEW)}
                scroll={false}
                prefetch={false}
                className={buttonClasses('primary', 'min-h-9 px-3.5')}
              >
                <Plus aria-hidden className="size-4" />
                {kinds(`${kind}.add`)}
              </Link>
            )}
          </EmptyState>
        )}
        {items.length > 0 && (
          <table className="data-table">
            <thead>
              <tr>
                {canChoose && <ChoiceHead choice={choice} />}
                {columns.map(({ name, label }) => (
                  <th key={name} scope="col">
                    {label}
                  </th>
                ))}
                <th scope="col" className={ACTIONS_CELL}>
                  {t('actions')}
                </th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id} className="hover:bg-hover/50 relative">
                  {canChoose && (
                    <ChoiceCell
                      choice={choice}
                      id={item.id}
                      name={[item.firstName, item.lastName]
                        .filter((part) => typeof part === 'string')
                        .join(' ')}
                    />
                  )}
                  {columns.map(({ name, label, show }, index) => (
                    <td key={name} data-label={label}>
                      {index === 0 ? (
                        // The link covers the whole row, so the row is easy to hit.
                        <Link
                          href={hrefOf(item.id)}
                          scroll={false}
                          prefetch={false}
                          className="after:absolute after:inset-0"
                        >
                          {show(item)}
                        </Link>
                      ) : (
                        show(item)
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
              ))}
            </tbody>
          </table>
        )}
      </TablePanel>
      {canChoose && <DriverChoice choice={choice} />}
    </div>
  );
}

interface RecordSheetProps {
  readonly kind: RecordKind;
  readonly id: string | null;
  /** A task that was chosen in the list. */
  readonly startsWith: Task | null;
  readonly onClose: () => void;
}

function RecordSheet({ kind, id, startsWith, onClose }: RecordSheetProps) {
  const t = useTranslations('records');
  const kinds = useTranslations('recordKinds');
  const errorText = useErrorText();
  const { tasks, names } = useTasks(kind);
  const record = useRecord(kind, id);
  const [dirty, setDirty] = useState(false);
  const [asksToDiscard, setAsksToDiscard] = useState(false);
  /** Something else than the form is open. */
  const [task, setTask] = useState<Exclude<Task, 'delete'> | 'updateRunsAfterSave' | null>(
    startsWith === 'delete' ? null : startsWith,
  );
  const endTask = () => setTask(null);
  const ready = id === null || record.data !== undefined;
  const hasDifferences = useHasDifferences(id ?? '');
  // The form has its own button to delete.
  const others = tasks.filter((name) => name !== 'delete');

  return (
    <Sheet
      title={id === null ? kinds(`${kind}.add`) : kinds(`${kind}.one`)}
      closeLabel={t('close')}
      size={RECORD_FORMS[kind].isWide === true ? 'large' : 'small'}
      onClose={() => (dirty ? setAsksToDiscard(true) : onClose())}
    >
      {record.isError && (
        <div className="p-5">
          <Notice tone="danger">{errorText(record.error)}</Notice>
        </div>
      )}
      {!ready && !record.isError && <Skeleton rows={8} />}
      {task === 'cancelTrips' && id !== null && <CancelPlanned orderId={id} onBack={endTask} />}
      {task === 'dispatchers' && id !== null && (
        <DriverDispatchers driverId={id} onDone={endTask} />
      )}
      {task === 'odometer' && id !== null && <OdometerHistory vehicleId={id} onBack={endTask} />}
      {(task === 'updateRuns' || task === 'updateRunsAfterSave') && id !== null && (
        // The form still has the values from before saving, so it is not shown again.
        <UpdateRuns
          scheduleId={id}
          afterSave={task === 'updateRunsAfterSave'}
          onBack={task === 'updateRuns' ? endTask : onClose}
        />
      )}
      {others.length > 0 && id !== null && ready && task === null && (
        // Leaving the form would lose what was typed.
        <div className="border-line flex flex-wrap gap-2 border-b px-5 py-2.5">
          {others.map((name) => {
            const Icon = TASK_ICONS[name];
            return (
              <Button key={name} disabled={dirty} onClick={() => setTask(name)}>
                <Icon aria-hidden className="size-4" />
                {names[name]}
              </Button>
            );
          })}
        </div>
      )}
      {ready && task === null && (
        <RecordForm
          // A newer version starts the form again with its values.
          key={record.data?.version}
          kind={kind}
          opened={record.data ?? null}
          onClose={onClose}
          onReload={() => void record.refetch().then(() => setDirty(false))}
          onSaved={
            tasks.includes('updateRuns') && id !== null
              ? () => {
                  setDirty(false);
                  void hasDifferences().then((found) =>
                    found ? setTask('updateRunsAfterSave') : onClose(),
                  );
                }
              : undefined
          }
          startsWithDelete={startsWith === 'delete'}
          asksToDiscard={asksToDiscard}
          onKeepEditing={() => setAsksToDiscard(false)}
          onDirtyChange={setDirty}
        />
      )}
    </Sheet>
  );
}
