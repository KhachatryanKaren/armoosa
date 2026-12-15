'use client';

import { auditPageSchema, type AuditEvent } from '@armoosa/contracts';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/button';
import { Badge, EmptyState, Notice, Skeleton, type Tone } from '@/components/feedback';
import { Select } from '@/components/field';
import { Page, Panel } from '@/components/layout';
import { useCompany } from '@/features/auth/session';
import { api } from '@/lib/api-client';
import { useFormat } from '@/lib/format';
import { useErrorText } from '@/lib/use-error-text';

const ACTIONS = ['CREATE', 'UPDATE', 'DELETE', 'READ'] as const;
const TONES: Record<(typeof ACTIONS)[number], Tone> = {
  CREATE: 'good',
  UPDATE: 'warning',
  DELETE: 'danger',
  READ: 'neutral',
};

export function AuditPage() {
  const t = useTranslations('audit');
  const records = useTranslations('records');
  const errorText = useErrorText();
  const { path, can } = useCompany();
  const [action, setAction] = useState('');
  const url = path('audit');
  const mayView = can('audit:view');
  const events = useInfiniteQuery({
    queryKey: [url, action],
    enabled: mayView,
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => {
      const params = new URLSearchParams({
        ...(action !== '' && { action }),
        ...(pageParam !== null && { cursor: pageParam }),
      });
      return api.get(`${url}?${params.toString()}`, auditPageSchema);
    },
    getNextPageParam: ({ nextCursor }) => nextCursor,
  });

  if (!mayView) {
    return <EmptyState title={records('noAccessTitle')} text={records('noAccessText')} />;
  }
  const items = events.data?.pages.flatMap((page) => page.items) ?? [];

  return (
    <Page title={t('title')} text={t('text')}>
      <Select
        aria-label={t('filter')}
        className="max-w-52"
        value={action}
        onChange={(event) => setAction(event.target.value)}
      >
        <option value="">{t('allActions')}</option>
        {ACTIONS.map((name) => (
          <option key={name} value={name}>
            {t(`actions.${name}`)}
          </option>
        ))}
      </Select>
      {events.isError && <Notice tone="danger">{errorText(events.error)}</Notice>}
      <Panel>
        {events.isPending && <Skeleton />}
        {events.isSuccess && items.length === 0 && (
          <EmptyState title={t('empty')} text={t('emptyText')} />
        )}
        <ul className="divide-line divide-y">
          {items.map((event) => (
            <AuditRow key={event.id} event={event} />
          ))}
        </ul>
      </Panel>
      {events.hasNextPage && (
        <Button
          className="self-center"
          busy={events.isFetchingNextPage}
          onClick={() => void events.fetchNextPage()}
        >
          {t('more')}
        </Button>
      )}
    </Page>
  );
}

/** Saved values as people know them, for example "Garage" for `GARAGE`. */
function useShownValue(): (value: unknown) => string {
  const t = useTranslations('records');
  const choices = useTranslations('choices');
  const roles = useTranslations('companies.roles');
  const show = (value: unknown): string => {
    if (value === null || value === undefined || value === '') {
      return '–';
    }
    if (typeof value === 'boolean') {
      return value ? t('yes') : t('no');
    }
    if (typeof value === 'string') {
      if (/^[A-Z_]+$/.test(value)) {
        const texts = [choices, roles].find((candidate) => candidate.has(value as never));
        return texts === undefined ? value : texts(value as never);
      }
      return value;
    }
    if (Array.isArray(value)) {
      return value.length === 0 ? '–' : value.map(show).join(', ');
    }
    return JSON.stringify(value);
  };
  return show;
}

function AuditRow({ event }: { event: AuditEvent }) {
  const t = useTranslations('audit');
  const fields = useTranslations('fields');
  const format = useFormat();
  const shown = useShownValue();
  // Fields that were and stayed empty say nothing.
  const names = Object.keys({ ...event.before, ...event.after }).filter(
    (name) => shown(event.before?.[name]) !== shown(event.after?.[name]),
  );

  return (
    <li>
      <details className="group">
        <summary className="hover:bg-canvas/60 flex list-none flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3">
          <Badge tone={TONES[event.action]}>{t(`actions.${event.action}`)}</Badge>
          <span className="font-medium">
            {t.has(`entities.${event.entityType}` as never)
              ? t(`entities.${event.entityType}` as never)
              : event.entityType}
          </span>
          <span className="text-muted">{event.actorName}</span>
          <time dateTime={event.createdAt} className="text-muted ml-auto tabular-nums">
            {format.moment(event.createdAt)}
          </time>
        </summary>
        <div className="bg-canvas/60 px-4 py-3">
          {names.length > 0 && (
            <table className="data-table mb-3">
              <thead>
                <tr>
                  <th scope="col">{t('field')}</th>
                  <th scope="col">{t('before')}</th>
                  <th scope="col">{t('after')}</th>
                </tr>
              </thead>
              <tbody>
                {names.map((name) => (
                  <tr key={name}>
                    <td>{fields.has(name as never) ? fields(name as never) : name}</td>
                    <td data-label={t('before')} className="break-all">
                      {shown(event.before?.[name])}
                    </td>
                    <td data-label={t('after')} className="break-all">
                      {shown(event.after?.[name])}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {event.reason !== null && (
            <p className="mb-2 break-words">{t('reason', { reason: event.reason })}</p>
          )}
          <p className="text-muted text-xs break-all">
            {t('origin', { ip: event.ip ?? '–', browser: event.userAgent ?? '–' })}
          </p>
        </div>
      </details>
    </li>
  );
}
