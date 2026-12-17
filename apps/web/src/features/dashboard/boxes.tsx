'use client';

import type { Deadline, Overview, RecordKind } from '@armoosa/contracts';
import type { OverviewBox, OverviewBoxName } from '@armoosa/domain';
import {
  Bus,
  CircleCheck,
  CircleDashed,
  IdCard,
  PhoneIncoming,
  Route,
  TriangleAlert,
  Users,
  Wrench,
  type LucideIcon,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { classes } from '@/components/classes';
import { Badge, EmptyState } from '@/components/feedback';
import { Panel } from '@/components/layout';
import { useCompany } from '@/features/auth/session';
import { toneOf } from '@/features/dispatch/run-problems';
import { useRecordText } from '@/features/records/use-record-text';
import { TripStatusBadge } from '@/features/trips/trip-status';
import { daysBetween, useFormat } from '@/lib/format';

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
  { name: 'openDefects', href: 'inspections', icon: Wrench },
] as const;

const PAGES: Record<Deadline['kind'], string> = {
  vehicles: 'vehicles?open=',
  drivers: 'drivers?open=',
  driverCredentials: 'drivers?tab=driverCredentials&open=',
  authorizations: 'authorizations?open=',
} satisfies Partial<Record<RecordKind, string>>;

/** Whether the person has the right for anything in the box. */
const HAS_CONTENT: Record<OverviewBoxName, (overview: Overview) => boolean> = {
  PROBLEMS: ({ problems }) => problems !== undefined,
  TODAY: ({ today }) => today !== undefined,
  FLEET: (overview) => COUNTERS.some(({ name }) => overview[name] !== undefined),
  PICKUPS: ({ pickups }) => pickups !== undefined,
  DEADLINES: () => true,
};

export const isAvailable = (name: OverviewBoxName, overview: Overview): boolean =>
  HAS_CONTENT[name](overview);

interface BoxProps {
  readonly overview: Overview;
  readonly isWide: boolean;
}

const BOXES: Record<OverviewBoxName, (props: BoxProps) => ReactNode> = {
  PROBLEMS: Problems,
  TODAY: Today,
  FLEET: Fleet,
  PICKUPS: Pickups,
  DEADLINES: Deadlines,
};

interface BoxesProps {
  readonly boxes: readonly OverviewBox[];
  readonly overview: Overview;
}

export function Boxes({ boxes, overview }: BoxesProps) {
  // Nothing to say about problems is the normal case, so it takes no place.
  const isNeeded = (name: OverviewBoxName) =>
    isAvailable(name, overview) && (name !== 'PROBLEMS' || overview.problems?.length !== 0);
  return (
    <div className="grid items-start gap-5 lg:grid-cols-2">
      {boxes
        .filter(({ name, isShown }) => isShown && isNeeded(name))
        .map(({ name, isWide }) => {
          const Box = BOXES[name];
          return (
            <div key={name} className={classes('min-w-0', isWide && 'lg:col-span-2')}>
              <Box overview={overview} isWide={isWide} />
            </div>
          );
        })}
    </div>
  );
}

function Problems({ overview: { problems = [] } }: BoxProps) {
  const t = useTranslations('dashboard');
  const text = useRecordText();
  const format = useFormat();
  const { company } = useCompany();
  return (
    <ListPanel title={t('boxes.PROBLEMS')}>
      {problems.map((problem) => (
        <Row key={problem.id}>
          <Badge tone={toneOf(problem.severity)}>{text.choice(problem.type)}</Badge>
          <Link
            href={`/${company.slug}/dispatch?date=${problem.day}`}
            className="font-medium after:absolute after:inset-0"
          >
            {problem.runName}
          </Link>
          {problem.description !== text.choice(problem.type) && (
            <span className="text-muted min-w-0 flex-1 truncate">{problem.description}</span>
          )}
          <span className="ml-auto tabular-nums">{format.day(problem.day)}</span>
        </Row>
      ))}
    </ListPanel>
  );
}

function Today({ overview: { today }, isWide }: BoxProps) {
  const t = useTranslations('dashboard');
  const { can, company } = useCompany();
  return (
    <Counters title={t('boxes.TODAY')} className={isWide ? 'lg:grid-cols-5' : ''}>
      {TODAY.map(({ name, icon }) => (
        <Counter
          key={name}
          icon={icon}
          label={t(`today.${name}`)}
          value={today?.[name] ?? 0}
          href={`/${company.slug}/${can('dispatch:view') ? 'dispatch' : 'trips'}`}
          // Work that still waits for somebody.
          waiting={name === 'unassigned' || name === 'willCalls'}
        />
      ))}
    </Counters>
  );
}

function Fleet({ overview, isWide }: BoxProps) {
  const t = useTranslations('dashboard');
  const { company } = useCompany();
  const shown = COUNTERS.filter(({ name }) => overview[name] !== undefined);
  return (
    <Counters
      title={t('boxes.FLEET')}
      className={isWide ? (shown.length > 4 ? 'lg:grid-cols-5' : 'lg:grid-cols-4') : ''}
    >
      {shown.map(({ name, href, icon }) => {
        const value = overview[name];
        return (
          value !== undefined && (
            <Counter
              key={name}
              icon={icon}
              label={t(`counters.${name}`)}
              value={value}
              href={`/${company.slug}/${href}`}
              waiting={name === 'openIncidents' || name === 'openDefects'}
            />
          )
        );
      })}
    </Counters>
  );
}

function Pickups({ overview: { pickups = [] } }: BoxProps) {
  const t = useTranslations('dashboard');
  const format = useFormat();
  const { company } = useCompany();
  return (
    <ListPanel
      title={t('boxes.PICKUPS')}
      empty={
        pickups.length === 0 && <EmptyState title={t('noPickups')} text={t('noPickupsText')} />
      }
    >
      {pickups.map(({ tripId, status, memberName, pickupAt, from, to, runName }) => (
        <Row key={tripId}>
          <span className="min-w-18 font-medium tabular-nums">{format.time(pickupAt)}</span>
          <div className="min-w-0 flex-1">
            <Link
              href={`/${company.slug}/trips?open=${tripId}`}
              className="font-medium after:absolute after:inset-0"
            >
              {memberName}
            </Link>
            <p className="text-muted truncate">{`${from} → ${to}`}</p>
          </div>
          <div className="flex flex-col items-end gap-1">
            <TripStatusBadge status={status} />
            {runName !== null && <span className="text-muted text-xs">{runName}</span>}
          </div>
        </Row>
      ))}
    </ListPanel>
  );
}

function Deadlines({ overview: { deadlines } }: BoxProps) {
  const t = useTranslations('dashboard');
  const records = useTranslations('records');
  const text = useRecordText();
  const format = useFormat();
  const { company } = useCompany();
  return (
    <ListPanel
      title={t('boxes.DEADLINES')}
      empty={
        deadlines.length === 0 && (
          <EmptyState title={t('noDeadlines')} text={t('noDeadlinesText')} />
        )
      }
    >
      {deadlines.map(({ kind, recordId, name, field, date }) => {
        const daysLeft = daysBetween(format.today, date);
        return (
          <Row key={`${recordId}-${field}`}>
            <Link
              href={`/${company.slug}/${PAGES[kind]}${recordId}`}
              className="min-w-40 font-medium after:absolute after:inset-0"
            >
              {name}
            </Link>
            <span className="text-muted">
              {kind === 'driverCredentials' ? text.choice(field) : text.field(field)}
            </span>
            {/* Both stay together when the row is too narrow. */}
            <span className="ml-auto flex items-center gap-3">
              <span className="tabular-nums">{format.day(date)}</span>
              {daysLeft < 0 ? (
                <Badge tone="danger">{records('expired')}</Badge>
              ) : (
                <Badge tone="warning">{records('daysLeft', { days: daysLeft })}</Badge>
              )}
            </span>
          </Row>
        );
      })}
    </ListPanel>
  );
}

interface ListPanelProps {
  readonly title: string;
  /** Shown in place of a list without rows. */
  readonly empty?: ReactNode;
  readonly children: ReactNode;
}

function ListPanel({ title, empty = false, children }: ListPanelProps) {
  return (
    <Panel>
      <h2 className="border-line border-b px-4 py-3 font-semibold">{title}</h2>
      {empty === false ? (
        <div role="list" className="divide-line divide-y">
          {children}
        </div>
      ) : (
        empty
      )}
    </Panel>
  );
}

/** The first link inside covers the whole row. */
function Row({ children }: { children: ReactNode }) {
  return (
    <div
      role="listitem"
      className="hover:bg-canvas/60 relative flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3"
    >
      {children}
    </div>
  );
}

interface CountersProps {
  readonly title: string;
  /** For the number of columns on a large screen. */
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
