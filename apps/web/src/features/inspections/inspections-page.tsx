'use client';

import {
  INSPECTION_FILTERS,
  inspectionPageSchema,
  type Inspection,
  type InspectionQuery,
} from '@armoosa/contracts';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/button';
import { Badge, EmptyState, Notice, Skeleton } from '@/components/feedback';
import { Field, Input, Select } from '@/components/field';
import { Page, Panel } from '@/components/layout';
import { useCompany } from '@/features/auth/session';
import { api } from '@/lib/api-client';
import { useFormat } from '@/lib/format';
import { useErrorText } from '@/lib/use-error-text';

export function InspectionsPage() {
  const t = useTranslations('inspections');
  const records = useTranslations('records');
  const errorText = useErrorText();
  const { can, path } = useCompany();
  const [show, setShow] = useState<InspectionQuery['show']>('OPEN');
  const [page, setPage] = useState(1);
  const url = path('inspections');
  const list = useQuery({
    queryKey: [url, show, page],
    enabled: can('vehicles:view'),
    queryFn: () => api.get(`${url}?show=${show}&page=${page}`, inspectionPageSchema),
    placeholderData: keepPreviousData,
  });

  if (!can('vehicles:view')) {
    return <EmptyState title={records('noAccessTitle')} text={records('noAccessText')} />;
  }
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
      toolbar={
        <>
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
          {list.data !== undefined && (
            <p role="status" className="text-muted px-1 tabular-nums">
              {records('total', { count: total })}
            </p>
          )}
        </>
      }
    >
      {list.isError && <Notice tone="danger">{errorText(list.error)}</Notice>}
      <Panel>
        {list.isPending && <Skeleton />}
        {list.data !== undefined && total === 0 && (
          <EmptyState title={t(`empty.${show}`)} text={t('emptyText')} />
        )}
        <ul className="divide-line divide-y">
          {items.map((inspection) => (
            <InspectionRow key={inspection.id} inspection={inspection} url={url} />
          ))}
        </ul>
      </Panel>
      {pages > 1 && (
        <div className="flex items-center justify-end gap-2">
          <Button disabled={page === 1} onClick={() => setPage(page - 1)}>
            {records('previous')}
          </Button>
          <span className="text-muted tabular-nums">{records('pageOf', { page, pages })}</span>
          <Button disabled={page === pages} onClick={() => setPage(page + 1)}>
            {records('next')}
          </Button>
        </div>
      )}
    </Page>
  );
}

function InspectionRow({
  inspection,
  url,
}: {
  readonly inspection: Inspection;
  readonly url: string;
}) {
  const t = useTranslations('inspections');
  const format = useFormat();
  const errorText = useErrorText();
  const { can } = useCompany();
  const client = useQueryClient();
  const [resolution, setResolution] = useState<string | null>(null);
  const resolve = useMutation({
    mutationFn: () => api.send('POST', `${url}/${inspection.id}/resolve`, { resolution }),
    // Also after an error: another person may have been faster.
    onSettled: () => client.invalidateQueries({ queryKey: [url] }),
  });
  const { id, vehicleName, driverName, runName, phase, defects, note, isSafe } = inspection;
  const isOpen = defects.length > 0 && inspection.resolvedAt === null;

  return (
    <li className="flex flex-col gap-2 px-4 py-3.5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="font-semibold">{vehicleName}</span>
        {!isSafe && <Badge tone={isOpen ? 'danger' : 'neutral'}>{t('unsafe')}</Badge>}
        {defects.length === 0 && <Badge tone="good">{t('allGood')}</Badge>}
        {isOpen && isSafe && <Badge tone="warning">{t('defects')}</Badge>}
        <span className="text-muted ml-auto text-xs">
          {`${t(`phases.${phase}`)}, ${format.moment(inspection.inspectedAt)}`}
        </span>
      </div>
      <p className="text-muted">{`${driverName}, ${runName}`}</p>
      {defects.length > 0 && <p>{defects.map((item) => t(`items.${item}`)).join(', ')}</p>}
      {note !== null && <p>{note}</p>}
      {inspection.resolvedAt !== null && (
        <p className="text-muted">
          {t('resolved', {
            text: inspection.resolution ?? '',
            name: inspection.resolvedBy ?? '',
            time: format.moment(inspection.resolvedAt),
          })}
        </p>
      )}
      {resolve.isError && <Notice tone="danger">{errorText(resolve.error)}</Notice>}
      {isOpen && can('vehicles:edit') && resolution === null && (
        <Button className="self-start" onClick={() => setResolution('')}>
          {t('resolve')}
        </Button>
      )}
      {isOpen && resolution !== null && (
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            resolve.mutate();
          }}
        >
          <Field id={`done-${id}`} label={t('done')} required className="min-w-60 flex-1">
            <Input
              id={`done-${id}`}
              autoFocus
              maxLength={1000}
              value={resolution}
              onChange={(event) => setResolution(event.target.value)}
            />
          </Field>
          <Button onClick={() => setResolution(null)}>{t('cancel')}</Button>
          <Button
            type="submit"
            variant="primary"
            busy={resolve.isPending}
            disabled={resolution.trim() === ''}
          >
            {t('save')}
          </Button>
        </form>
      )}
    </li>
  );
}
