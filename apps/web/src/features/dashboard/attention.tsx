'use client';

import type { Deadline, Overview, RecordKind } from '@armoosa/contracts';
import {
  Bell,
  CalendarClock,
  ChevronRight,
  CircleCheck,
  CircleDashed,
  Siren,
  TriangleAlert,
  Wrench,
  type LucideIcon,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { classes } from '@/components/classes';
import { Badge, type Tone } from '@/components/feedback';
import { useMyOpenAlerts } from '@/features/alerts/queries';
import { useCompany } from '@/features/auth/session';
import { toneOf } from '@/features/dispatch/run-problems';
import { useRecordText } from '@/features/records/use-record-text';
import { daysBetween, useFormat } from '@/lib/format';
import { Box, OpenRow } from './box';

const PAGES: Record<Deadline['kind'], string> = {
  vehicles: 'vehicles?open=',
  drivers: 'drivers?open=',
  driverCredentials: 'drivers?tab=driverCredentials&open=',
  authorizations: 'authorizations?open=',
} satisfies Partial<Record<RecordKind, string>>;

/** Everything that waits for somebody. What is in order is not listed. */
export function Attention({ overview }: { overview: Overview }) {
  const t = useTranslations('dashboard');
  const format = useFormat();
  const { company, can } = useCompany();
  const alerts = useMyOpenAlerts().length;
  const { problems = [], deadlines, today, openDefects = 0 } = overview;
  // The problems on runs are incidents too.
  const incidents = overview.openIncidents ?? problems.length;
  const unassigned = today?.unassigned ?? 0;
  const ended = deadlines.filter(({ date }) => date < format.today).length;
  const total = alerts + incidents + unassigned + openDefects + deadlines.length;

  const line = (name: 'alerts' | 'unassigned' | 'defects', count: number, rest: LineLook) =>
    count > 0 && (
      <li key={name} className="hover:bg-hover/50 relative flex items-center gap-3 px-5 py-3.5">
        <ChevronRight aria-hidden className="text-muted size-4 shrink-0" />
        <Line
          {...rest}
          count={count}
          text={t(`attention.${name}Text`)}
          title={
            <Link href={`/${company.slug}/${rest.href}`} className="after:absolute after:inset-0">
              {t(`attention.${name}`)}
            </Link>
          }
        />
      </li>
    );

  return (
    <Box
      icon={TriangleAlert}
      title={t('boxes.ATTENTION')}
      aside={total > 0 && <Badge tone="warning">{format.number(total)}</Badge>}
    >
      {total === 0 ? (
        <p className="text-muted flex items-center gap-2.5 px-5 py-6">
          <CircleCheck aria-hidden className="text-good size-5 shrink-0" />
          {t('attention.nothing')}
        </p>
      ) : (
        <ul className="divide-line divide-y">
          {line('alerts', alerts, { icon: Bell, tone: 'danger', href: 'alerts' })}
          {incidents > 0 && (
            <li>
              <OpenRow
                isOpen={problems.length > 0}
                summary={
                  <Line
                    icon={Siren}
                    tone="danger"
                    title={t('attention.incidents')}
                    text={t('attention.incidentsText')}
                    count={incidents}
                  />
                }
              >
                <Problems problems={problems} />
                {can('costs:view') && (
                  <p className="px-5 pb-3.5 pl-12">
                    <Link href={`/${company.slug}/costs?tab=incidents`} className="link">
                      {t('attention.openIncidents')}
                    </Link>
                  </p>
                )}
              </OpenRow>
            </li>
          )}
          {line('unassigned', unassigned, {
            icon: CircleDashed,
            tone: 'warning',
            href: can('dispatch:view') ? 'dispatch' : 'trips',
          })}
          {line('defects', openDefects, {
            icon: Wrench,
            tone: 'warning',
            href: 'inspections?tab=reports',
          })}
          {deadlines.length > 0 && (
            <li>
              <OpenRow
                summary={
                  <Line
                    icon={CalendarClock}
                    tone={ended > 0 ? 'danger' : 'warning'}
                    title={t('attention.documents')}
                    text={t('attention.documentsText', { ended })}
                    count={deadlines.length}
                  />
                }
              >
                <Deadlines deadlines={deadlines} />
              </OpenRow>
            </li>
          )}
        </ul>
      )}
    </Box>
  );
}

interface LineLook {
  readonly icon: LucideIcon;
  readonly tone: Extract<Tone, 'warning' | 'danger'>;
  readonly href: string;
}

interface LineProps extends Omit<LineLook, 'href'> {
  readonly title: ReactNode;
  readonly text: string;
  readonly count: number;
}

function Line({ icon: Icon, tone, title, text, count }: LineProps) {
  const format = useFormat();
  return (
    <>
      <span
        aria-hidden
        className={classes(
          'grid size-8 shrink-0 place-items-center rounded-lg',
          tone === 'danger' ? 'bg-danger-soft text-danger' : 'bg-warning-soft text-warning',
        )}
      >
        <Icon className="size-4" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-medium">{title}</span>
        <span className="text-muted block text-xs">{text}</span>
      </span>
      <span className="text-base font-semibold tabular-nums">{format.number(count)}</span>
    </>
  );
}

function Problems({ problems }: { problems: NonNullable<Overview['problems']> }) {
  const text = useRecordText();
  const format = useFormat();
  const { company } = useCompany();
  return (
    <ul className="pb-2">
      {problems.map(({ id, type, severity, day, runName, description }) => (
        <li key={id} className="hover:bg-hover/50 relative py-2 pr-5 pl-12">
          <span className="flex items-center justify-between gap-3">
            <Link
              href={`/${company.slug}/dispatch?date=${day}`}
              className="truncate font-medium after:absolute after:inset-0"
            >
              {runName}
            </Link>
            <Badge tone={toneOf(severity)}>{text.choice(type)}</Badge>
          </span>
          <span className="text-muted block truncate text-xs">
            {[format.day(day), ...(description === text.choice(type) ? [] : [description])].join(
              ' · ',
            )}
          </span>
        </li>
      ))}
    </ul>
  );
}

function Deadlines({ deadlines }: { deadlines: readonly Deadline[] }) {
  const records = useTranslations('records');
  const text = useRecordText();
  const format = useFormat();
  const { company } = useCompany();
  return (
    <ul className="pb-2">
      {deadlines.map(({ kind, recordId, name, field, date }) => {
        const daysLeft = daysBetween(format.today, date);
        return (
          <li key={`${recordId}-${field}`} className="hover:bg-hover/50 relative py-2 pr-5 pl-12">
            <span className="flex items-center justify-between gap-3">
              <Link
                href={`/${company.slug}/${PAGES[kind]}${recordId}`}
                className="truncate font-medium after:absolute after:inset-0"
              >
                {name}
              </Link>
              <Badge tone={daysLeft < 0 ? 'danger' : 'warning'}>
                {daysLeft < 0 ? records('expired') : records('daysLeft', { days: daysLeft })}
              </Badge>
            </span>
            <span className="text-muted block text-xs">
              {[
                kind === 'driverCredentials' ? text.choice(field) : text.field(field),
                format.day(date),
              ].join(' · ')}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
