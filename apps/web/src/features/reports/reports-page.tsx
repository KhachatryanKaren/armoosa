'use client';

import { REPORT_STATUSES, reportQuerySchema, type Report } from '@armoosa/contracts';
import {
  isCharged,
  REPORT_NAMES,
  REPORTS,
  GROUPED_REPORTS,
  REPORT_GROUPS,
  type AdjustableReport,
  type ReportName,
  type TripStatus,
} from '@armoosa/domain';
import { ClipboardCheck, Download, SlidersHorizontal } from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { Button, buttonClasses } from '@/components/button';
import { classes } from '@/components/classes';
import { EmptyState, Notice, Skeleton } from '@/components/feedback';
import { Input, Select } from '@/components/field';
import { Page } from '@/components/layout';
import { ACTIONS_CELL } from '@/components/row-menu';
import { TablePanel } from '@/components/table-panel';
import { Tabs } from '@/components/tabs';
import { Tile } from '@/components/tile';
import { useCompany } from '@/features/auth/session';
import { PAGE_ICONS } from '@/features/shell/page-icons';
import { OUTSIDE_TRIP } from '@/features/trips/trip-sheet';
import { saveFile } from '@/lib/save-file';
import { addDays, lastMonth, useFormat } from '@/lib/format';
import { useErrorText, useFieldErrorText } from '@/lib/use-error-text';
import { createXlsx } from '@/lib/xlsx';
import { AdjustmentSheet } from './adjustment-sheet';
import { useReport, useReportExport } from './queries';
import { ReportFilters, usedFilters, type ReportFilterValues } from './report-filters';
import { isNumeric, useReportText } from './use-report-text';

/** What these reports count is not clear from their name. */
const EXPLAINED: ReadonlySet<ReportName> = new Set(['onTime', 'lateTrips', 'speed', 'unpaid']);

const PERIODS = ['week', 'thisMonth', 'lastMonth', 'own'] as const;
type Period = (typeof PERIODS)[number];

function rangeOf(period: Exclude<Period, 'own'>, today: string): { from: string; to: string } {
  switch (period) {
    case 'week':
      return { from: addDays(today, -6), to: today };
    case 'thisMonth':
      return { from: `${today.slice(0, 7)}-01`, to: today };
    case 'lastMonth':
      return lastMonth(today);
  }
}

export function ReportsPage() {
  const records = useTranslations('records');
  const { can } = useCompany();
  const wanted = useSearchParams().get('report');
  const allowed = can('reports:view')
    ? REPORT_NAMES.filter((name) => can(REPORTS[name].permission))
    : [];
  const name = allowed.find((candidate) => candidate === wanted) ?? allowed[0];
  return name === undefined ? (
    <EmptyState title={records('noAccessTitle')} text={records('noAccessText')} />
  ) : (
    <OpenReport name={name} allowed={allowed} />
  );
}

interface OpenReportProps {
  readonly name: ReportName;
  readonly allowed: readonly ReportName[];
}

function OpenReport({ name, allowed }: OpenReportProps) {
  const t = useTranslations('reports');
  const trips = useTranslations('trips');
  const records = useTranslations('records');
  const errorText = useErrorText();
  const fieldError = useFieldErrorText();
  const format = useFormat();
  const text = useReportText();
  const { company, can } = useCompany();
  const pathname = usePathname();
  const [period, setPeriod] = useState<Period>('week');
  const [range, setRange] = useState(() => rangeOf('week', format.today));
  const [isAdjusting, setIsAdjusting] = useState(false);
  const [adjusting, setAdjusting] = useState<{
    readonly report: AdjustableReport;
    readonly targetId: string;
    readonly name: string;
  } | null>(null);
  const [groupBy, setGroupBy] = useState<string>('payer');
  // Kept while another report is open. Each report uses only the filters that it has.
  const [filters, setFilters] = useState<ReportFilterValues>({});
  const statuses = REPORT_STATUSES[name] ?? [];
  const used = usedFilters(name, filters);

  const { hasPeriod } = REPORTS[name];
  const parsed = reportQuerySchema.safeParse({ ...range, groupBy });
  const choice = parsed.data && {
    from: parsed.data.from,
    to: parsed.data.to,
    groupBy: parsed.data.groupBy,
    ...used,
  };
  const report = useReport(name, choice);
  // The old rows would not fit to a wrong period.
  const data = choice && report.data;
  const exported = useReportExport(name, async ({ columns, rows, totals }, { from, to }) => {
    const toRow = (row: Report['rows'][number]) =>
      row.map((value, index) =>
        value === null && index === 0
          ? t('none')
          : text.toExcel(columns[index]?.type ?? 'text', value),
      );
    const file = await createXlsx({
      name: t(`names.${name}`),
      currency: format.currencySign(),
      columns: columns.map((column) => ({
        title: t(`columns.${column.name}`),
        type: text.excelType(column.type),
      })),
      rows: rows.map(toRow),
      totals: totals && { label: t('total'), values: toRow(totals) },
    });
    saveFile(file, `${name}-${hasPeriod ? `${from}-${to}` : format.today}.xlsx`);
  });
  const adjustable: AdjustableReport | null =
    can('reportAdjustments:edit') && (name === 'trips' || name === 'runs') ? name : null;

  return (
    <Page
      title={t('title')}
      text={t(`texts.${name}`)}
      tabs={
        <Tabs
          label={t('report')}
          current={name}
          tabs={allowed.map((option) => ({
            name: option,
            label: t(`names.${option}`),
            href: option === allowed[0] ? pathname : `${pathname}?report=${option}`,
          }))}
        />
      }
      actions={
        <>
          {name === 'trips' && can('trips:edit') && can('dispatch:edit') && (
            <Link
              href={`/${company.slug}/trips?open=${OUTSIDE_TRIP}`}
              className={buttonClasses('secondary', 'min-h-9 px-3.5')}
            >
              <ClipboardCheck aria-hidden className="size-4" />
              {trips('outside.add')}
            </Link>
          )}
          {adjustable !== null && (
            <Button
              className="aria-pressed:bg-accent-soft aria-pressed:text-accent"
              aria-pressed={isAdjusting}
              onClick={() => setIsAdjusting(!isAdjusting)}
            >
              <SlidersHorizontal aria-hidden className="size-4" />
              {t('adjust.button')}
            </Button>
          )}
          <Button
            variant="primary"
            busy={exported.isPending}
            disabled={data === undefined || data.count === 0 || choice === undefined}
            onClick={() => choice && exported.mutate(choice)}
          >
            <Download aria-hidden className="size-4" />
            {t('export')}
          </Button>
        </>
      }
      toolbar={
        <>
          {hasPeriod &&
            (['from', 'to'] as const).map((side) => (
              <label key={side} className="text-muted flex items-center gap-2">
                {t(side)}
                <Input
                  type="date"
                  className="text-ink w-38"
                  value={range[side]}
                  onChange={(event) => {
                    setPeriod('own');
                    setRange((known) => ({ ...known, [side]: event.target.value }));
                  }}
                />
              </label>
            ))}
          {hasPeriod && (
            <Select
              aria-label={trips('period')}
              className="max-w-38"
              value={period}
              onChange={(event) => {
                const next = event.target.value as Period;
                setPeriod(next);
                if (next !== 'own') {
                  setRange(rangeOf(next, format.today));
                }
              }}
            >
              {PERIODS.map((option) => (
                <option key={option} value={option}>
                  {t(`periods.${option}`)}
                </option>
              ))}
            </Select>
          )}
          {GROUPED_REPORTS.includes(name) && (
            <Select
              aria-label={t('groupBy')}
              className="max-w-44"
              value={groupBy}
              onChange={(event) => setGroupBy(event.target.value)}
            >
              {REPORT_GROUPS.map((group) => (
                <option key={group} value={group}>
                  {t(`groups.${group}`)}
                </option>
              ))}
            </Select>
          )}
          <ReportFilters
            names={REPORTS[name].filters}
            statuses={statuses.map((value) => ({
              value,
              label: text.show(name === 'runs' || !hasPeriod ? 'choice' : 'tripStatus', value),
            }))}
            range={choice}
            value={{ ...filters, status: used.status ?? '' }}
            onChange={(change) => setFilters((known) => ({ ...known, ...change }))}
          />
          {Object.keys(used).length > 0 && (
            <Button variant="quiet" onClick={() => setFilters({})}>
              {t('clearFilters')}
            </Button>
          )}
        </>
      }
    >
      {!parsed.success && (
        <Notice tone="danger">{fieldError(parsed.error.issues[0]?.message)}</Notice>
      )}
      {(report.isError || exported.isError) && (
        <Notice tone="danger">{errorText(report.error ?? exported.error)}</Notice>
      )}
      {data !== undefined && data.cards.length > 0 && (
        <dl className="grid grid-cols-2 gap-2.5 sm:grid-cols-[repeat(auto-fit,minmax(9rem,1fr))]">
          {data.cards.map((card) => (
            <Tile
              key={card.name}
              label={t(`columns.${card.name}`)}
              value={text.show(card.type, card.value)}
            />
          ))}
        </dl>
      )}
      {EXPLAINED.has(name) && <p className="text-muted max-w-4xl">{t(`texts.${name}`)}</p>}
      {data?.withoutPrice != null && data.withoutPrice > 0 && (
        <Notice tone="warning">
          {t(name === 'unpaid' ? 'notBillable' : 'withoutPrice', { count: data.withoutPrice })}{' '}
          <Link href={`/${company.slug}/charges`} className="link">
            {t('toCharges')}
          </Link>
        </Notice>
      )}
      {choice !== undefined && (
        <TablePanel
          isOld={report.isPlaceholderData}
          footer={
            data !== undefined &&
            data.count > 0 && (
              <p
                role="status"
                className="border-line text-muted border-t px-4 py-3 text-xs tabular-nums"
              >
                {records('showing', { from: 1, to: data.rows.length, total: data.count })}
                {data.rows.length < data.count && ` · ${t('firstRows')}`}
              </p>
            )
          }
        >
          {report.isPending && <Skeleton />}
          {data !== undefined &&
            (data.count === 0 ? (
              <EmptyState
                icon={PAGE_ICONS.reports}
                title={t('emptyTitle')}
                text={hasPeriod ? t('emptyText') : undefined}
              />
            ) : (
              <ReportTable
                report={data}
                {...(adjustable !== null &&
                  isAdjusting && {
                    onAdjust: (id: string, label: string) =>
                      setAdjusting({ report: adjustable, targetId: id, name: label }),
                  })}
              />
            ))}
        </TablePanel>
      )}
      {adjusting !== null && <AdjustmentSheet {...adjusting} onClose={() => setAdjusting(null)} />}
    </Page>
  );
}

interface ReportTableProps {
  readonly report: Report;
  /** Gets the trip or the run of a row and its name. */
  readonly onAdjust?: (id: string, label: string) => void;
}

function ReportTable({ report: { columns, rows, totals, keys }, onAdjust }: ReportTableProps) {
  const t = useTranslations('reports');
  const { show } = useReportText();
  const cell = (type: Report['columns'][number]['type']) =>
    classes(
      isNumeric(type) && 'tabular-nums md:text-right',
      // A long address is cut on a wide screen. The mouse and the Excel file show all of it.
      type === 'text' ? 'md:max-w-72 md:truncate' : 'whitespace-nowrap',
    );
  const statusPlace = columns.findIndex(({ type }) => type === 'tripStatus');
  /** Only a finished trip has figures. A run always has its planned hours. */
  const hasFigures = (row: Report['rows'][number]) =>
    statusPlace === -1 || isCharged(row[statusPlace] as TripStatus);
  return (
    <table className="data-table">
      <thead>
        <tr>
          {columns.map(({ name, type }) => (
            <th key={name} scope="col" className={cell(type)}>
              {t(`columns.${name}`)}
            </th>
          ))}
          {onAdjust !== undefined && (
            <th scope="col" className={ACTIONS_CELL}>
              {t('adjust.column')}
            </th>
          )}
        </tr>
      </thead>
      <tbody>
        {rows.map((row, index) => (
          <tr key={index}>
            {columns.map(({ name, type }, place) => {
              const value = row[place] ?? null;
              const shown = place === 0 && value === null ? t('none') : show(type, value);
              return (
                <td
                  key={name}
                  data-label={t(`columns.${name}`)}
                  title={type === 'text' ? shown : undefined}
                  className={cell(type)}
                >
                  {shown}
                </td>
              );
            })}
            {onAdjust !== undefined && (
              <td className={classes(ACTIONS_CELL, !hasFigures(row) && 'max-md:hidden')}>
                {hasFigures(row) && (
                  <button
                    type="button"
                    aria-label={t('adjust.open', { name: String(row[0]) })}
                    className="link"
                    onClick={() => onAdjust(keys?.[index] ?? '', String(row[0]))}
                  >
                    {t('adjust.button')}
                  </button>
                )}
              </td>
            )}
          </tr>
        ))}
      </tbody>
      {totals !== null && (
        <tfoot className="font-semibold">
          <tr>
            {columns.map(({ name, type }, place) => {
              const value = totals[place] ?? null;
              return (
                <td
                  key={name}
                  data-label={t(`columns.${name}`)}
                  className={classes(cell(type), value === null && place > 0 && 'max-md:hidden')}
                >
                  {place === 0 ? t('total') : value !== null && show(type, value)}
                </td>
              );
            })}
            {onAdjust !== undefined && <td className={classes(ACTIONS_CELL, 'max-md:hidden')} />}
          </tr>
        </tfoot>
      )}
    </table>
  );
}
