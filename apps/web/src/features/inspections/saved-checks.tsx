'use client';

import {
  INSPECTION_FILTERS,
  inspectionPageSchema,
  type Inspection,
  type InspectionQuery,
} from '@armoosa/contracts';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useState, type ReactNode } from 'react';
import { Button } from '@/components/button';
import { Badge, EmptyState, Notice, Skeleton } from '@/components/feedback';
import { Field, Input, Select } from '@/components/field';
import { Page } from '@/components/layout';
import { Pager, TablePanel } from '@/components/table-panel';
import { useCompany } from '@/features/auth/session';
import { PAGE_ICONS } from '@/features/shell/page-icons';
import { api } from '@/lib/api-client';
import { useFormat } from '@/lib/format';
import { useErrorText } from '@/lib/use-error-text';

/** What drivers found, and what was done about it. */
export function SavedChecks({ tabs }: { readonly tabs: ReactNode }) {
  const t = useTranslations('inspections');
  const errorText = useErrorText();
  const { path } = useCompany();
  const [show, setShow] = useState<InspectionQuery['show']>('OPEN');
  const [page, setPage] = useState(1);
  const url = path('inspections');
  const list = useQuery({
    queryKey: [url, show, page],
    queryFn: () => api.get(`${url}?show=${show}&page=${page}`, inspectionPageSchema),
    placeholderData: keepPreviousData,
  });
  const { items = [], total = 0, pageSize = 1 } = list.data ?? {};
  const pages = Math.max(1, Math.ceil(total / pageSize));
  // Resolving the last one of the last page leaves that page empty.
  if (list.data !== undefined && !list.isPlaceholderData && page > pages) {
    setPage(pages);
  }

  return (
    <Page
      title={t('title')}
      text={t('text')}
      tabs={tabs}
      toolbar={
        <Select
          aria-label={t('show')}
          className="max-w-60"
          value={show}
          onChange={(event) => {
            setShow(event.target.value as InspectionQuery['show']);
            setPage(1);
          }}
        >
          {INSPECTION_FILTERS.map((name) => (
            <option key={name} value={name}>
              {t(`filters.${name}`)}
            </option>
          ))}
        </Select>
      }
    >
      {list.isError && <Notice tone="danger">{errorText(list.error)}</Notice>}
      <TablePanel
        isOld={list.isPlaceholderData}
        footer={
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
        {list.isPending && <Skeleton />}
        {list.data !== undefined && total === 0 && (
          <EmptyState
            icon={PAGE_ICONS.inspections}
            title={t(`empty.${show}`)}
            text={t('emptyText')}
          />
        )}
        {items.length > 0 && (
          <table className="data-table">
            <thead>
              <tr>
                {(['vehicle', 'driver', 'check', 'result', 'repair'] as const).map((name) => (
                  <th key={name} scope="col">
                    {t(`columns.${name}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {items.map((inspection) => (
                <CheckRow key={inspection.id} inspection={inspection} url={url} />
              ))}
            </tbody>
          </table>
        )}
      </TablePanel>
    </Page>
  );
}

interface CheckRowProps {
  readonly inspection: Inspection;
  readonly url: string;
}

function CheckRow({ inspection, url }: CheckRowProps) {
  const t = useTranslations('inspections');
  const format = useFormat();
  const { vehicleName, driverName, runName, phase, ownDefects, note, isSafe } = inspection;
  const defects = [...inspection.defects.map((item) => t(`items.${item}`)), ...ownDefects];
  const isOpen = defects.length > 0 && inspection.resolvedAt === null;

  return (
    <tr>
      <td className="font-semibold">{vehicleName}</td>
      <td data-label={t('columns.driver')}>
        <div>
          {driverName}
          <span className="text-muted block text-xs">{runName}</span>
        </div>
      </td>
      <td data-label={t('columns.check')}>
        <div>
          {t(`phases.${phase}`)}
          <span className="text-muted block text-xs">{format.moment(inspection.inspectedAt)}</span>
        </div>
      </td>
      <td data-label={t('columns.result')}>
        <div className="flex max-w-sm flex-col items-start gap-1 max-md:items-end">
          {defects.length === 0 && <Badge tone="good">{t('allGood')}</Badge>}
          {defects.length > 0 && (
            <Badge tone={!isOpen ? 'neutral' : isSafe ? 'warning' : 'danger'}>
              {isSafe ? t('defects') : t('unsafe')}
            </Badge>
          )}
          {defects.length > 0 && <span>{defects.join(', ')}</span>}
          {note !== null && <span className="text-muted">{note}</span>}
        </div>
      </td>
      <td data-label={t('columns.repair')} className={defects.length === 0 ? 'max-md:hidden' : ''}>
        {isOpen && <Repair id={inspection.id} url={url} />}
        {inspection.resolvedAt !== null && (
          <div className="max-w-sm">
            {inspection.resolution}
            <span className="text-muted block text-xs">
              {`${inspection.resolvedBy ?? ''}, ${format.moment(inspection.resolvedAt)}`}
            </span>
          </div>
        )}
      </td>
    </tr>
  );
}

function Repair({ id, url }: { readonly id: string; readonly url: string }) {
  const t = useTranslations('inspections');
  const errorText = useErrorText();
  const { can } = useCompany();
  const client = useQueryClient();
  const [resolution, setResolution] = useState<string | null>(null);
  const resolve = useMutation({
    mutationFn: () => api.send('POST', `${url}/${id}/resolve`, { resolution }),
    // Also after an error: another person may have been faster.
    onSettled: () => client.invalidateQueries({ queryKey: [url] }),
  });

  if (!can('vehicles:edit')) {
    return null;
  }
  if (resolution === null) {
    return <Button onClick={() => setResolution('')}>{t('resolve')}</Button>;
  }
  return (
    <form
      className="flex min-w-60 flex-col gap-2 text-left"
      onSubmit={(event) => {
        event.preventDefault();
        resolve.mutate();
      }}
    >
      {resolve.isError && <Notice tone="danger">{errorText(resolve.error)}</Notice>}
      <Field id={`done-${id}`} label={t('done')} required>
        <Input
          id={`done-${id}`}
          autoFocus
          maxLength={1000}
          value={resolution}
          onChange={(event) => setResolution(event.target.value)}
        />
      </Field>
      <div className="flex justify-end gap-2">
        <Button onClick={() => setResolution(null)}>{t('cancel')}</Button>
        <Button
          type="submit"
          variant="primary"
          busy={resolve.isPending}
          disabled={resolution.trim() === ''}
        >
          {t('save')}
        </Button>
      </div>
    </form>
  );
}
