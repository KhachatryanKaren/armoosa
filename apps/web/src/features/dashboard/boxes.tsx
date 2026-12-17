'use client';

import type { Overview } from '@armoosa/contracts';
import type { OverviewBox, OverviewBoxName } from '@armoosa/domain';
import {
  Bus,
  CalendarClock,
  CircleDashed,
  IdCard,
  PhoneIncoming,
  Activity,
  Truck,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { classes } from '@/components/classes';
import { Panel } from '@/components/layout';
import { useCompany } from '@/features/auth/session';
import { useFormat } from '@/lib/format';
import { Attention } from './attention';
import { Box, OpenRow } from './box';
import { DayTrips, Routes, type DayProps } from './day-trips';

const TODAY = [
  { name: 'trips', icon: CalendarClock, waits: false },
  // Work that still waits for somebody.
  { name: 'unassigned', icon: CircleDashed, waits: true },
  { name: 'willCalls', icon: PhoneIncoming, waits: true },
  { name: 'inProgress', icon: Activity, waits: false },
] as const;

const FLEET = [
  { name: 'activeMembers', working: 'membersToday', href: 'members', icon: Users },
  { name: 'activeVehicles', working: 'vehiclesToday', href: 'vehicles', icon: Bus },
  { name: 'activeDrivers', working: 'driversOnShift', href: 'drivers', icon: IdCard },
] as const;

/** Whether the person has the right for anything in the box. */
const HAS_CONTENT: Record<OverviewBoxName, (overview: Overview) => boolean> = {
  TODAY: ({ today }) => today !== undefined,
  ROUTES: ({ today }) => today !== undefined,
  TRIPS: ({ today }) => today !== undefined,
  ATTENTION: () => true,
  FLEET: (overview) => FLEET.some(({ name }) => overview[name] !== undefined),
};

export const isAvailable = (name: OverviewBoxName, overview: Overview): boolean =>
  HAS_CONTENT[name](overview);

interface BoxContentProps extends DayProps {
  readonly overview: Overview;
}

/** The counters of today are always over the two columns. */
const COLUMN_BOXES: Record<
  Exclude<OverviewBoxName, 'TODAY'>,
  (props: BoxContentProps) => ReactNode
> = {
  ROUTES: Routes,
  TRIPS: DayTrips,
  ATTENTION: Attention,
  FLEET: Fleet,
};

interface BoxesProps {
  readonly boxes: readonly OverviewBox[];
  readonly overview: Overview;
}

export function Boxes({ boxes, overview }: BoxesProps) {
  const format = useFormat();
  const [day, setDay] = useState(format.today);
  const shown = boxes.filter(({ name, isShown }) => isShown && isAvailable(name, overview));
  const columns = [true, false]
    .map((isWide) =>
      shown.flatMap(({ name, ...box }, place) =>
        name !== 'TODAY' && box.isWide === isWide ? [{ name, place }] : [],
      ),
    )
    .filter(({ length }) => length > 0);

  return (
    <>
      {overview.today !== undefined && shown.some(({ name }) => name === 'TODAY') && (
        <Today today={overview.today} />
      )}
      <div
        className={classes(
          'flex flex-col gap-4 lg:grid lg:items-start',
          columns.length > 1 && 'lg:grid-cols-[minmax(0,2fr)_minmax(18rem,1fr)]',
        )}
      >
        {columns.map((column) => (
          // On a phone there is one column, in the order that the person chose.
          <div key={column[0]?.name} className="contents lg:flex lg:flex-col lg:gap-4">
            {column.map(({ name, place }) => {
              const Content = COLUMN_BOXES[name];
              return (
                <div key={name} className="min-w-0" style={{ order: place }}>
                  <Content overview={overview} day={day} onDay={setDay} />
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </>
  );
}

function Today({ today }: { today: NonNullable<Overview['today']> }) {
  const t = useTranslations('dashboard');
  const { can, company } = useCompany();
  const page = can('dispatch:view') ? 'dispatch' : 'trips';
  return (
    <section aria-label={t('boxes.TODAY')}>
      <dl className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {TODAY.map(({ name, icon, waits }) => (
          <Counter
            key={name}
            icon={icon}
            label={t(`today.${name}`)}
            text={t(`today.${name}Text`, {
              count: name === 'trips' ? today.completed : today[name],
            })}
            value={today[name]}
            href={`/${company.slug}/${page}`}
            isWaiting={waits && today[name] > 0}
          />
        ))}
      </dl>
    </section>
  );
}

interface CounterProps {
  readonly icon: LucideIcon;
  readonly label: string;
  readonly text: string;
  readonly value: number;
  readonly href: string;
  readonly isWaiting: boolean;
}

function Counter({ icon: Icon, label, text, value, href, isWaiting }: CounterProps) {
  const format = useFormat();
  return (
    <Panel className="hover:border-accent relative flex items-center gap-3 px-3.5 py-3 transition-colors">
      <span
        aria-hidden
        className={classes(
          'grid size-8 shrink-0 place-items-center rounded-lg max-sm:hidden',
          isWaiting ? 'bg-warning-soft text-warning' : 'bg-canvas text-muted',
        )}
      >
        <Icon className="size-4" />
      </span>
      <dt className="min-w-0 flex-1">
        <Link href={href} className="block font-semibold after:absolute after:inset-0">
          {label}
        </Link>
        <span className="text-muted block text-xs">{text}</span>
      </dt>
      <dd className="text-xl font-bold tabular-nums">{format.number(value)}</dd>
    </Panel>
  );
}

function Fleet({ overview }: BoxContentProps) {
  const t = useTranslations('dashboard');
  const format = useFormat();
  const { company } = useCompany();
  return (
    <Box icon={Truck} title={t('boxes.FLEET')}>
      <ul className="divide-line divide-y">
        {FLEET.map(({ name, working, href, icon: Icon }) => {
          const value = overview[name];
          return (
            value !== undefined && (
              <li key={name}>
                <OpenRow
                  summary={
                    <>
                      <Icon aria-hidden className="text-muted size-4.5 shrink-0" />
                      <span className="flex-1 font-medium">{t(`fleet.${name}`)}</span>
                      <span className="text-base font-semibold tabular-nums">
                        {format.number(value)}
                      </span>
                    </>
                  }
                >
                  <div className="flex flex-col items-start gap-2 px-5 pb-4 pl-12">
                    <p className="text-muted">
                      {t(`fleet.${working}`, { count: overview[working] ?? 0 })}
                    </p>
                    <Link href={`/${company.slug}/${href}`} className="link">
                      {t(`fleet.${href}`)}
                    </Link>
                  </div>
                </OpenRow>
              </li>
            )
          );
        })}
      </ul>
    </Box>
  );
}
