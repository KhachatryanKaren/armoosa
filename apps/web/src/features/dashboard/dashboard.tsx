'use client';

import { overviewSchema, type Deadline, type RecordKind } from '@armoosa/contracts';
import { useQuery } from '@tanstack/react-query';
import {
  Bus,
  CircleCheck,
  CircleDashed,
  IdCard,
  PhoneIncoming,
  Route,
  TriangleAlert,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { classes } from '@/components/classes';
import { Badge, EmptyState, Notice, Skeleton } from '@/components/feedback';
import { Page, Panel } from '@/components/layout';
import { useCompany } from '@/features/auth/session';
import { toneOf } from '@/features/dispatch/run-problems';
import { useRecordText } from '@/features/records/use-record-text';
import { api } from '@/lib/api-client';
import { daysBetween, useFormat } from '@/lib/format';
import { useErrorText } from '@/lib/use-error-text';

const TODAY = [
  { name: 'trips', icon: Route },
  { name: 'unassigned', icon: CircleDashed },
  { name: 'willCalls', icon: PhoneIncoming },
  { name: 'inProgress', icon: Bus },
  { name: 'completed', icon: CircleCheck },
] as const;

const COUNTERS = [
  { name: 'activeMembers', href: 'members', icon: Users },
  { name: 'activeDrivers', href: 'drivers', icon: IdCard },
  { name: 'activeVehicles', href: 'vehicles', icon: Bus },
  { name: 'openIncidents', href: 'costs?tab=incidents', icon: TriangleAlert },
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
  const { can, company, path, user } = useCompany();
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
          {overview.data.problems !== undefined && overview.data.problems.length > 0 && (
            <Panel>
              <h2 className="border-line border-b px-4 py-3 font-semibold">{t('problems')}</h2>
              <ul className="divide-line divide-y">
                {overview.data.problems.map((problem) => (
                  <li
                    key={problem.id}
                    className="hover:bg-canvas/60 relative flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3"
                  >
                    <Badge tone={toneOf(problem.severity)}>{text.choice(problem.type)}</Badge>
                    <Link
                      href={`/${company.slug}/dispatch?date=${problem.day}`}
                      className="font-medium after:absolute after:inset-0"
                    >
                      {problem.runName}
                    </Link>
                    {problem.description !== text.choice(problem.type) && (
                      <span className="text-muted min-w-0 flex-1 truncate">
                        {problem.description}
                      </span>
                    )}
                    <span className="ml-auto tabular-nums">{format.day(problem.day)}</span>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
          {overview.data.today !== undefined && (
            <Counters title={t('today.title')} className="lg:grid-cols-5">
              {TODAY.map(({ name, icon }) => (
                <Counter
                  key={name}
                  icon={icon}
                  label={t(`today.${name}`)}
                  value={overview.data.today?.[name] ?? 0}
                  href={`/${company.slug}/${can('dispatch:view') ? 'dispatch' : 'trips'}`}
                  // Work that still waits for somebody.
                  waiting={name === 'unassigned' || name === 'willCalls'}
                />
              ))}
            </Counters>
          )}
          <Counters title={t('fleet')} className="lg:grid-cols-4">
            {COUNTERS.map(({ name, href, icon }) => {
              const value = overview.data[name];
              return (
                value !== undefined && (
                  <Counter
                    key={name}
                    icon={icon}
                    label={t(`counters.${name}`)}
                    value={value}
                    href={`/${company.slug}/${href}`}
                    waiting={name === 'openIncidents'}
                  />
                )
              );
            })}
          </Counters>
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

interface CountersProps {
  readonly title: string;
  readonly className: string;
  readonly children: ReactNode;
}

function Counters({ title, className, children }: CountersProps) {
  return (
    <section className="flex flex-col gap-2.5">
      <h2 className="font-semibold">{title}</h2>
      <dl className={classes('grid grid-cols-2 gap-3', className)}>{children}</dl>
    </section>
  );
}

interface CounterProps {
  readonly icon: LucideIcon;
  readonly label: string;
  readonly value: number;
  readonly href: string;
  /** Marks a number above zero as something to do. */
  readonly waiting: boolean;
}

function Counter({ icon: Icon, label, value, href, waiting }: CounterProps) {
  const format = useFormat();
  const marked = waiting && value > 0;
  return (
    <Panel className="hover:border-accent relative flex items-center gap-3.5 p-4 transition-colors">
      <span
        aria-hidden
        className={classes(
          'grid size-10 shrink-0 place-items-center rounded-lg',
          marked ? 'bg-warning-soft text-warning' : 'bg-accent-soft text-accent',
        )}
      >
        <Icon className="size-5" />
      </span>
      <div className="flex min-w-0 flex-col-reverse">
        <dt className="text-muted">
          <Link href={href} className="after:absolute after:inset-0">
            {label}
          </Link>
        </dt>
        <dd className="text-2xl leading-tight font-semibold tabular-nums">
          {format.number(value)}
        </dd>
      </div>
    </Panel>
  );
}
