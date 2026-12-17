'use client';

import { reportQuerySchema, type Report } from '@armoosa/contracts';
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
import { Download } from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { Button } from '@/components/button';
import { classes } from '@/components/classes';
import { EmptyState, Notice, Skeleton } from '@/components/feedback';
import { Input, Select } from '@/components/field';
import { Page, Panel } from '@/components/layout';
import { useCompany } from '@/features/auth/session';
import { saveFile } from '@/lib/save-file';
import { addDays, lastMonth, useFormat } from '@/lib/format';
import { useErrorText, useFieldErrorText } from '@/lib/use-error-text';
import { createXlsx } from '@/lib/xlsx';
import { AdjustmentSheet } from './adjustment-sheet';
import { useReport, useReportExport } from './queries';
import { isNumeric, useReportText } from './use-report-text';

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
  const records = useTranslations('records');
  const trips = useTranslations('trips');
  const errorText = useErrorText();
  const fieldError = useFieldErrorText();
  const format = useFormat();
  const text = useReportText();
  const { company, can } = useCompany();
  const pathname = usePathname();
  const router = useRouter();
  const [period, setPeriod] = useState<Period>('thisMonth');
  const [range, setRange] = useState(() => rangeOf('thisMonth', format.today));
  const [adjusting, setAdjusting] = useState<{
    readonly report: AdjustableReport;
    readonly targetId: string;
    readonly name: string;
  } | null>(null);
  const [groupBy, setGroupBy] = useState<string>('payer');

  const { hasPeriod } = REPORTS[name];
  const parsed = reportQuerySchema.safeParse({ ...range, groupBy });
  const choice = parsed.data && {
    from: parsed.data.from,
    to: parsed.data.to,
    groupBy: parsed.data.groupBy,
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

  return (
    <Page
      title={t('title')}
      text={t(`texts.${name}`)}
      actions={
        <Button
          variant="primary"
          busy={exported.isPending}
          disabled={data === undefined || data.count === 0 || choice === undefined}
          onClick={() => choice && exported.mutate(choice)}
        >
          <Download aria-hidden className="size-4" />
          {t('export')}
        </Button>
      }
      toolbar={
        <>
          <Select
            aria-label={t('report')}
            className="max-w-52"
            value={name}
            onChange={(event) => {
              exported.reset();
              router.replace(`${pathname}?report=${event.target.value}`, { scroll: false });
            }}
          >
            {allowed.map((option) => (
              <option key={option} value={option}>
                {t(`names.${option}`)}
              </option>
            ))}
          </Select>
          {hasPeriod && (
            <Select
              aria-label={trips('period')}
              className="max-w-44"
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
          {hasPeriod &&
            period === 'own' &&
            (['from', 'to'] as const).map((side) => (
              <Input
                key={side}
                type="date"
                aria-label={t(side)}
                className="max-w-40"
                value={range[side]}
                onChange={(event) =>
                  setRange((known) => ({ ...known, [side]: event.target.value }))
                }
              />
            ))}
          {GROUPED_REPORTS.includes(name) && (
            <Select
              aria-label={t('groupBy')}
              className="max-w-48"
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
          {data !== undefined && (
            <p role="status" className="text-muted px-1 tabular-nums">
              {records('total', { count: data.count })}
            </p>
          )}
        </>
      }
    >
      {/* Says what the chosen report counts, which its name alone does not. */}
      <p className="text-muted -mt-2 max-w-3xl">{t(`texts.${name}`)}</p>
      {!parsed.success && (
        <Notice tone="danger">{fieldError(parsed.error.issues[0]?.message)}</Notice>
      )}
      {(report.isError || exported.isError) && (
        <Notice tone="danger">{errorText(report.error ?? exported.error)}</Notice>
      )}
      {data?.withoutPrice != null && data.withoutPrice > 0 && (
        <Notice tone="warning">
          {t(name === 'unpaid' ? 'notBillable' : 'withoutPrice', { count: data.withoutPrice })}{' '}
          <Link href={`/${company.slug}/charges`} className="link">
            {t('toCharges')}
          </Link>
        </Notice>
      )}
      {choice !== undefined && (
        <Panel className={classes('overflow-x-auto', report.isPlaceholderData && 'opacity-70')}>
          {report.isPending && <Skeleton />}
          {data !== undefined &&
            (data.count === 0 ? (
              <EmptyState title={t('emptyTitle')} text={hasPeriod ? t('emptyText') : undefined} />
            ) : (
              <ReportTable
                report={data}
                {...(can('reportAdjustments:edit') &&
                  (name === 'trips' || name === 'runs') && {
                    onAdjust: (id: string, label: string) =>
                      setAdjusting({ report: name, targetId: id, name: label }),
                  })}
              />
            ))}
        </Panel>
      )}
      {data !== undefined && data.rows.length < data.count && (
        <p className="text-muted">{t('firstRows', { count: data.rows.length })}</p>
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
          {onAdjust !== undefined && <th scope="col">{t('adjust.column')}</th>}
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
              <td className={hasFigures(row) ? undefined : 'max-md:hidden'}>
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
            {onAdjust !== undefined && <td className="max-md:hidden" />}
          </tr>
        </tfoot>
      )}
    </table>
  );
}
