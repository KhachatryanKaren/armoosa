'use client';

import {
  isImportKind,
  RECORD_PERIODS,
  recordDefinition,
  retiredStatusOf,
  type RecordKind,
  type RecordPeriod,
} from '@armoosa/contracts';
import {
  CalendarDays,
  CalendarSync,
  CalendarX2,
  Gauge,
  Pencil,
  Plus,
  UserRoundCog,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { z } from 'zod';
import { Button } from '@/components/button';
import { classes } from '@/components/classes';
import { EmptyState, Notice, Skeleton } from '@/components/feedback';
import { SearchInput, Select, Switch } from '@/components/field';
import { Page, Panel } from '@/components/layout';
import { Sheet } from '@/components/sheet';
import { useCompany } from '@/features/auth/session';
import { DriverDispatchers } from '@/features/dispatchers/dispatcher-form';
import { ImportRecords } from '@/features/import/import-records';
import { CancelPlanned } from '@/features/schedules/cancel-planned';
import { CreatePlanned, isPlanKind } from '@/features/schedules/create-planned';
import { UpdateRuns, useHasDifferences } from '@/features/schedules/update-runs';
import { OdometerHistory } from '@/features/vehicles/odometer-history';
import { useDebounced } from '@/lib/use-debounced';
import { useErrorText } from '@/lib/use-error-text';
import { fieldsOf, RECORD_FORMS } from './forms';
import { useRecord, useRecords } from './queries';
import { RecordForm } from './record-form';
import { RecordValue } from './record-value';
import { SECTIONS, viewPermission, type Section } from './sections';
import { useRecordText } from './use-record-text';

const NEW = 'new';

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
  const mayEdit = can(`${recordDefinition(kind).area}:edit` as never);

  if (!can(viewPermission(section))) {
    return <EmptyState title={t('noAccessTitle')} text={t('noAccessText')} />;
  }

  const address = (open?: string) => {
    const next = new URLSearchParams({ ...(kind !== tabs[0] && { tab: kind }) });
    if (open !== undefined) {
      next.set('open', open);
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
                  : 'text-muted hover:bg-canvas hover:text-ink',
              )}
            >
              {kinds(`${tab}.title`)}
            </Link>
          ))}
        </nav>
      )}
      <RecordList
        key={kind}
        kind={kind}
        hrefOf={address}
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
          key={`${kind}-${opened}`}
          kind={kind}
          id={opened === NEW ? null : opened}
          onClose={() => router.push(address(), { scroll: false })}
        />
      )}
    </Page>
  );
}

interface RecordListProps {
  readonly kind: RecordKind;
  readonly hrefOf: (id: string) => string;
  /** Buttons at the end of the filters. */
  readonly actions: ReactNode;
}

function RecordList({ kind, hrefOf, actions }: RecordListProps) {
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
  const columns = RECORD_FORMS[kind].columns.flatMap((name) =>
    specs.filter((spec) => spec.name === name),
  );
  const filtered = search !== '' || status !== '' || (hasDays && period !== 'ALL');
  const { items = [], total = 0, pageSize = 1, hidden = 0, names = {} } = records.data ?? {};
  const pages = Math.max(1, Math.ceil(total / pageSize));
  // Deleting the last record of the last page leaves that page empty.
  if (records.data !== undefined && !records.isPlaceholderData && page > pages) {
    setPage(pages);
  }

  return (
    <div className="flex flex-col gap-3">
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
      <Panel className={classes('overflow-x-auto', records.isPlaceholderData && 'opacity-70')}>
        {records.isPending && <Skeleton />}
        {records.data !== undefined && total === 0 && (
          <EmptyState
            title={filtered || hidden > 0 ? t('nothingFound') : kinds(`${kind}.emptyTitle`)}
            text={
              hidden > 0 && retired !== undefined
                ? t(`hidden.${retired}`, { count: hidden })
                : filtered
                  ? t('nothingFoundText')
                  : kinds(`${kind}.emptyText`)
            }
          />
        )}
        {items.length > 0 && (
          <table className="data-table">
            <thead>
              <tr>
                {columns.map(({ name }) => (
                  <th key={name} scope="col">
                    {text.field(name)}
                  </th>
                ))}
                <th scope="col" className="w-0 text-right">
                  {t('actions')}
                </th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id} className="hover:bg-canvas/60 relative">
                  {columns.map((spec, index) => (
                    <td key={spec.name} data-label={text.field(spec.name)}>
                      {index === 0 ? (
                        // The link covers the whole row, so the row is easy to hit.
                        <Link
                          href={hrefOf(item.id)}
                          scroll={false}
                          prefetch={false}
                          className="font-medium after:absolute after:inset-0"
                        >
                          <RecordValue spec={spec} item={item} names={names} />
                        </Link>
                      ) : (
                        <RecordValue spec={spec} item={item} names={names} />
                      )}
                    </td>
                  ))}
                  {/* The whole row opens the record. The pencil only shows it. */}
                  <td aria-hidden className="text-muted text-right max-md:hidden">
                    <Pencil className="inline size-4" />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>
      {records.data !== undefined && total > 0 && (
        <div className="flex flex-wrap items-center justify-end gap-3">
          <p role="status" className="text-muted mr-auto">
            {t('showing', {
              from: (page - 1) * pageSize + 1,
              to: (page - 1) * pageSize + items.length,
              total,
            })}
          </p>
          {pages > 1 && (
            <>
              <span className="text-muted">{t('pageOf', { page, pages })}</span>
              <Button disabled={page <= 1} onClick={() => setPage(page - 1)}>
                {t('previous')}
              </Button>
              <Button disabled={page >= pages} onClick={() => setPage(page + 1)}>
                {t('next')}
              </Button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

interface RecordSheetProps {
  readonly kind: RecordKind;
  readonly id: string | null;
  readonly onClose: () => void;
}

function RecordSheet({ kind, id, onClose }: RecordSheetProps) {
  const t = useTranslations('records');
  const kinds = useTranslations('recordKinds');
  const schedules = useTranslations('schedules');
  const dispatchers = useTranslations('dispatchers');
  const odometer = useTranslations('odometer');
  const errorText = useErrorText();
  const record = useRecord(kind, id);
  const [dirty, setDirty] = useState(false);
  const [asksToDiscard, setAsksToDiscard] = useState(false);
  /** Something else than the form is open. */
  const [task, setTask] = useState<
    'cancelTrips' | 'dispatchers' | 'odometer' | 'updateRuns' | 'updateRunsAfterSave' | null
  >(null);
  const endTask = () => setTask(null);
  const { can } = useCompany();
  const ready = id === null || record.data !== undefined;
  const offersCancel = kind === 'standingOrders' && can('schedules:edit');
  const offersUpdate = kind === 'runSchedules' && can('schedules:edit');
  const hasDifferences = useHasDifferences(id ?? '');
  const offersDispatchers = kind === 'drivers' && can('dispatcherAssignment:edit');
  const offersOdometer = kind === 'vehicles';

  return (
    <Sheet
      title={id === null ? kinds(`${kind}.add`) : kinds(`${kind}.one`)}
      closeLabel={t('close')}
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
      {(offersCancel || offersUpdate || offersDispatchers || offersOdometer) &&
        id !== null &&
        ready &&
        task === null && (
          // Leaving the form would lose what was typed.
          <div className="border-line border-b px-5 py-2.5">
            {offersCancel && (
              <Button disabled={dirty} onClick={() => setTask('cancelTrips')}>
                <CalendarX2 aria-hidden className="size-4" />
                {schedules('cancelTrips.open')}
              </Button>
            )}
            {offersUpdate && (
              <Button disabled={dirty} onClick={() => setTask('updateRuns')}>
                <CalendarSync aria-hidden className="size-4" />
                {schedules('updateRuns.open')}
              </Button>
            )}
            {offersDispatchers && (
              <Button disabled={dirty} onClick={() => setTask('dispatchers')}>
                <UserRoundCog aria-hidden className="size-4" />
                {dispatchers('title')}
              </Button>
            )}
            {offersOdometer && (
              <Button disabled={dirty} onClick={() => setTask('odometer')}>
                <Gauge aria-hidden className="size-4" />
                {odometer('title')}
              </Button>
            )}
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
            offersUpdate && id !== null
              ? () => {
                  setDirty(false);
                  void hasDifferences().then((found) =>
                    found ? setTask('updateRunsAfterSave') : onClose(),
                  );
                }
              : undefined
          }
          asksToDiscard={asksToDiscard}
          onKeepEditing={() => setAsksToDiscard(false)}
          onDirtyChange={setDirty}
        />
      )}
    </Sheet>
  );
}
