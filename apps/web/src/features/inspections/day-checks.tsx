'use client';

import { inspectionDaySchema, type DayCheck, type InspectionDay } from '@armoosa/contracts';
import type { InspectionPhase } from '@armoosa/domain';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, RefreshCw } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState, type ReactNode } from 'react';
import { Button } from '@/components/button';
import { classes } from '@/components/classes';
import { Badge, EmptyState, Notice, Skeleton } from '@/components/feedback';
import { Input } from '@/components/field';
import { Page } from '@/components/layout';
import { TablePanel } from '@/components/table-panel';
import { useCompany } from '@/features/auth/session';
import { PAGE_ICONS } from '@/features/shell/page-icons';
import { api } from '@/lib/api-client';
import { addDays, useFormat } from '@/lib/format';
import { useErrorText } from '@/lib/use-error-text';

type Run = InspectionDay['runs'][number];

/** Which vehicles of one day are checked. */
export function DayChecks({ tabs }: { readonly tabs: ReactNode }) {
  const t = useTranslations('inspections');
  const runTexts = useTranslations('choices');
  const format = useFormat();
  const errorText = useErrorText();
  const { path } = useCompany();
  // Empty means today, so the page goes on after midnight.
  const [chosen, setDay] = useState<string | null>(null);
  const day = chosen ?? format.today;
  const url = path('inspections');
  const list = useQuery({
    queryKey: [url, 'day', day],
    queryFn: () => api.get(`${url}/day?day=${day}`, inspectionDaySchema),
  });
  const { runs = [], phases = [], isRequired = false } = list.data ?? {};
  const done = runs.filter(({ BEFORE }) => BEFORE !== null).length;
  const isCounted = runs.length > 0 && phases.includes('BEFORE');

  return (
    <Page
      title={t('title')}
      text={t('text')}
      tabs={tabs}
      toolbar={
        <>
          <Button iconOnly aria-label={t('day.previous')} onClick={() => setDay(addDays(day, -1))}>
            <ChevronLeft aria-hidden className="size-4" />
          </Button>
          <div className="w-40">
            <Input
              type="date"
              aria-label={t('day.date')}
              value={day}
              onChange={(event) => {
                if (event.target.value !== '') {
                  setDay(event.target.value);
                }
              }}
            />
          </div>
          <Button iconOnly aria-label={t('day.next')} onClick={() => setDay(addDays(day, 1))}>
            <ChevronRight aria-hidden className="size-4" />
          </Button>
          {isCounted && (
            <p role="status" className="flex flex-wrap items-center gap-2 px-1">
              {t('day.count', { done, total: runs.length })}
              {done < runs.length && (
                <Badge tone="warning">{t('day.notDone', { count: runs.length - done })}</Badge>
              )}
            </p>
          )}
        </>
      }
      actions={
        <Button onClick={() => void list.refetch()}>
          <RefreshCw aria-hidden className={classes('size-4', list.isFetching && 'animate-spin')} />
          {t('day.refresh')}
        </Button>
      }
    >
      {list.isError && <Notice tone="danger">{errorText(list.error)}</Notice>}
      <TablePanel
        footer={
          runs.length > 0 && (
            <p className="border-line text-muted border-t px-5 py-3 text-xs tabular-nums">
              {t('day.units', { count: runs.length })}
            </p>
          )
        }
      >
        {list.isPending && <Skeleton />}
        {list.data !== undefined && runs.length === 0 && (
          <EmptyState
            icon={PAGE_ICONS.inspections}
            title={t('day.empty')}
            text={t('day.emptyText')}
          />
        )}
        {runs.length > 0 && (
          <table className="data-table">
            <thead>
              <tr>
                {(['unit', 'driver', 'vehicle', 'starts', 'BEFORE', 'AFTER'] as const).map(
                  (name) => (
                    <th key={name} scope="col">
                      {t(`day.${name}`)}
                    </th>
                  ),
                )}
              </tr>
            </thead>
            <tbody>
              {runs.map((run) => (
                <tr key={run.id}>
                  <td>
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold">{run.name}</span>
                      <Badge tone={run.status === 'ACTIVE' ? 'good' : 'neutral'}>
                        {runTexts(run.status as 'PLANNED')}
                      </Badge>
                    </span>
                    {run.unitName !== null && (
                      <span className="text-muted block text-xs">
                        {t('day.unitName', { name: run.unitName })}
                      </span>
                    )}
                  </td>
                  <td data-label={t('day.driver')}>
                    {run.driverName ?? <span className="text-muted">{t('day.noDriver')}</span>}
                  </td>
                  <td data-label={t('day.vehicle')}>
                    {run.vehicleName ?? <span className="text-muted">{t('day.noVehicle')}</span>}
                  </td>
                  <td data-label={t('day.starts')} className="whitespace-nowrap tabular-nums">
                    {format.clockTime(run.startTime)}
                  </td>
                  {(['BEFORE', 'AFTER'] as const).map((phase) => (
                    <td key={phase} data-label={t(`day.${phase}`)}>
                      <CheckCell
                        run={run}
                        phase={phase}
                        hasForm={phases.includes(phase)}
                        isRequired={isRequired}
                        url={url}
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </TablePanel>
    </Page>
  );
}

interface CheckCellProps {
  readonly run: Run;
  readonly phase: InspectionPhase;
  readonly hasForm: boolean;
  readonly isRequired: boolean;
  readonly url: string;
}

function CheckCell({ run, phase, hasForm, isRequired, url }: CheckCellProps) {
  const t = useTranslations('inspections.day');
  const { [phase]: check } = run;
  if (check !== null) {
    return <Result check={check} />;
  }
  if (!hasForm) {
    return <span className="text-muted">{t('noForm')}</span>;
  }
  if (phase === 'AFTER' && run.status !== 'FINISHED') {
    return <span className="text-muted">{t('later')}</span>;
  }
  return (
    <div className="flex flex-col items-start gap-1.5 max-md:items-end">
      {phase === 'BEFORE' && run.uncheckedBy !== null ? (
        <>
          <Badge>{t('without')}</Badge>
          <span className="text-muted text-xs">{t('withoutBy', { name: run.uncheckedBy })}</span>
        </>
      ) : (
        <Badge tone="warning">{t('missing')}</Badge>
      )}
      {phase === 'BEFORE' && isRequired && run.status === 'PLANNED' && !run.hasStarted && (
        <StartWithout run={run} url={url} />
      )}
    </div>
  );
}

function Result({ check }: { readonly check: DayCheck }) {
  const t = useTranslations('inspections.day');
  const format = useFormat();
  const { defects, isSafe, isResolved, inspectedAt } = check;
  return (
    <div className="flex flex-col items-start gap-1 max-md:items-end">
      {defects === 0 ? (
        <Badge tone="good">{t('good')}</Badge>
      ) : isResolved ? (
        <Badge tone="good">{t('repaired')}</Badge>
      ) : (
        <Badge tone={isSafe ? 'warning' : 'danger'}>
          {isSafe ? t('defects', { count: defects }) : t('unsafe')}
        </Badge>
      )}
      <span className="text-muted text-xs tabular-nums">{format.time(inspectedAt)}</span>
    </div>
  );
}

/** The driver is here, but for example the phone does not work. */
function StartWithout({ run, url }: { readonly run: Run; readonly url: string }) {
  const t = useTranslations('inspections.day');
  const errorText = useErrorText();
  const { can } = useCompany();
  const client = useQueryClient();
  const isAllowed = run.uncheckedBy !== null;
  const change = useMutation({
    mutationFn: () =>
      api.send('POST', `${url}/day/${run.id}/start-without`, { allowed: !isAllowed }),
    onSettled: () => client.invalidateQueries({ queryKey: [url] }),
  });
  if (!can('runs:edit')) {
    return null;
  }
  return (
    <>
      <Button busy={change.isPending} onClick={() => change.mutate()}>
        {isAllowed ? t('askAgain') : t('letStart')}
      </Button>
      {change.isError && <Notice tone="danger">{errorText(change.error)}</Notice>}
    </>
  );
}
