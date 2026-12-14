'use client';

import { overviewSchema, type Deadline, type RecordKind } from '@armoosa/contracts';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { Badge, EmptyState, Notice, Skeleton } from '@/components/feedback';
import { Page, Panel } from '@/components/layout';
import { useCompany } from '@/features/auth/session';
import { useRecordText } from '@/features/records/use-record-text';
import { api } from '@/lib/api-client';
import { daysBetween, useFormat } from '@/lib/format';
import { useErrorText } from '@/lib/use-error-text';

const COUNTERS = [
  { name: 'activeMembers', href: 'members' },
  { name: 'activeDrivers', href: 'drivers' },
  { name: 'activeVehicles', href: 'vehicles' },
  { name: 'openIncidents', href: 'costs?tab=incidents' },
] as const;

const PAGES: Record<Deadline['kind'], string> = {
  vehicles: 'vehicles?open=',
  drivers: 'drivers?open=',
  driverCredentials: 'drivers?tab=driverCredentials&open=',
  authorizations: 'authorizations?open=',
} satisfies Partial<Record<RecordKind, string>>;

export function Dashboard() {
  const t = useTranslations('dashboard');
  const records = useTranslations('records');
  const text = useRecordText();
  const errorText = useErrorText();
  const format = useFormat();
  const { company, path, user } = useCompany();
  const url = path('overview');
  const overview = useQuery({
    queryKey: [url],
    queryFn: () => api.get(url, overviewSchema),
  });

  return (
    <Page title={t('title', { name: user.firstName })} text={format.day(format.today)}>
      {overview.isError && <Notice tone="danger">{errorText(overview.error)}</Notice>}
      {overview.isPending && <Skeleton />}
      {overview.data !== undefined && (
        <>
          <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {COUNTERS.map(({ name, href }) => {
              const value = overview.data[name];
              return (
                value !== undefined && (
                  <Panel key={name} className="hover:border-accent relative p-4">
                    <dt className="text-muted">
                      <Link
                        href={`/${company.slug}/${href}`}
                        className="after:absolute after:inset-0"
                      >
                        {t(`counters.${name}`)}
                      </Link>
                    </dt>
                    <dd className="mt-1 text-3xl font-semibold tabular-nums">
                      {format.number(value)}
                    </dd>
                  </Panel>
                )
              );
            })}
          </dl>
          <Panel>
            <h2 className="border-line border-b px-4 py-3 font-semibold">{t('deadlines')}</h2>
            {overview.data.deadlines.length === 0 ? (
              <EmptyState title={t('noDeadlines')} text={t('noDeadlinesText')} />
            ) : (
              <ul className="divide-line divide-y">
                {overview.data.deadlines.map(({ kind, recordId, name, field, date }) => {
                  const daysLeft = daysBetween(format.today, date);
                  return (
                    <li
                      key={`${recordId}-${field}`}
                      className="hover:bg-canvas/60 relative flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3"
                    >
                      <Link
                        href={`/${company.slug}/${PAGES[kind]}${recordId}`}
                        className="min-w-40 font-medium after:absolute after:inset-0"
                      >
                        {name}
                      </Link>
                      <span className="text-muted">
                        {kind === 'driverCredentials' ? text.choice(field) : text.field(field)}
                      </span>
                      <span className="ml-auto tabular-nums">{format.day(date)}</span>
                      {daysLeft < 0 ? (
                        <Badge tone="danger">{records('expired')}</Badge>
                      ) : (
                        <Badge tone="warning">{records('daysLeft', { days: daysLeft })}</Badge>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </Panel>
        </>
      )}
    </Page>
  );
}
