'use client';

import {
  BellRing,
  Building2,
  Bus,
  CalendarClock,
  ChevronDown,
  ChartColumn,
  ClipboardCheck,
  FileCheck2,
  FileHeart,
  FileText,
  History,
  IdCard,
  LayoutDashboard,
  ListChecks,
  MessageSquare,
  NotebookPen,
  ReceiptText,
  Repeat,
  Route,
  Settings,
  SquareKanban,
  UserCog,
  Users,
  Wallet,
  Wrench,
  type LucideIcon,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link, { useLinkStatus } from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { classes } from '@/components/classes';
import { AlertCount } from '@/features/alerts/alert-count';
import { useCompany } from '@/features/auth/session';
import { MessageCount } from '@/features/messages/message-count';
import { NAVIGATION, type GroupName, type PageName } from './navigation';

const ICONS: Readonly<Record<PageName, LucideIcon>> = {
  dashboard: LayoutDashboard,
  dispatch: SquareKanban,
  alerts: BellRing,
  messages: MessageSquare,
  charges: ReceiptText,
  invoices: FileText,
  claims: FileHeart,
  reports: ChartColumn,
  trips: Route,
  'trip-log': NotebookPen,
  runs: CalendarClock,
  scheduling: Repeat,
  members: Users,
  facilities: Building2,
  drivers: IdCard,
  vehicles: Bus,
  inspections: ClipboardCheck,
  costs: Wrench,
  payers: Wallet,
  authorizations: FileCheck2,
  team: UserCog,
  reference: ListChecks,
  settings: Settings,
  audit: History,
};

/** Marks the pressed button at once, also when the page itself needs a moment. */
function PressedMark() {
  const { pending } = useLinkStatus();
  return (
    pending && <span aria-hidden className="bg-accent-soft absolute inset-0 -z-10 rounded-lg" />
  );
}

const CLOSED_KEY = 'menu-closed';

function readClosed(): readonly GroupName[] {
  try {
    return JSON.parse(localStorage.getItem(CLOSED_KEY) ?? '[]') as GroupName[];
  } catch {
    return [];
  }
}

/** The pages of the menu that this person may open, with their addresses. */
export function usePages() {
  const t = useTranslations('navigation');
  const { company, can } = useCompany();
  return NAVIGATION.map((group) => ({
    name: group.name,
    items: group.items
      .filter(({ permission }) => permission === undefined || can(permission))
      .map(({ name }) => ({
        name,
        label: t(`items.${name}`),
        href: `/${company.slug}${name === 'dashboard' ? '' : `/${name}`}`,
      })),
  })).filter(({ items }) => items.length > 0);
}

interface NavigationMenuProps {
  /** Only icons. */
  readonly narrow?: boolean;
  /** Shows only the pages with these letters in their name. */
  readonly search?: string;
  readonly onNavigate?: () => void;
}

export function NavigationMenu({ narrow = false, search = '', onNavigate }: NavigationMenuProps) {
  const t = useTranslations('navigation');
  const pathname = usePathname();
  const wanted = search.trim().toLowerCase();
  // Read after the first paint, because the server does not know the choice.
  const [closed, setClosed] = useState<readonly GroupName[] | null>(null);
  const closedNow = closed ?? (typeof window === 'undefined' ? [] : readClosed());

  const toggle = (name: GroupName) => {
    const next = closedNow.includes(name)
      ? closedNow.filter((other) => other !== name)
      : [...closedNow, name];
    setClosed(next);
    try {
      localStorage.setItem(CLOSED_KEY, JSON.stringify(next));
    } catch {
      // Storage can be blocked. The choice then lasts until the page is closed.
    }
  };

  const groups = usePages()
    .map((group) => ({
      ...group,
      items: group.items.filter(({ label }) => label.toLowerCase().includes(wanted)),
    }))
    .filter(({ items }) => items.length > 0);

  if (groups.length === 0) {
    return <p className="text-muted px-3 py-2">{t('noPage')}</p>;
  }
  return (
    <nav aria-label={t('label')} className="flex flex-col gap-4">
      {groups.map(({ name, items }) => {
        const isOpen = narrow || wanted !== '' || !closedNow.includes(name);
        const groupLabel = t(`groups.${name}`);
        return (
          <div key={name}>
            {!narrow && (
              <button
                type="button"
                aria-expanded={isOpen}
                title={t(isOpen ? 'hideGroup' : 'showGroup', { name: groupLabel })}
                onClick={() => toggle(name)}
                suppressHydrationWarning
                className="text-muted hover:text-ink mb-1 flex w-full items-center gap-2 rounded-md px-2 py-1 text-xs font-semibold tracking-wider uppercase"
              >
                <ChevronDown
                  aria-hidden
                  className={classes('size-3.5 transition-transform', !isOpen && '-rotate-90')}
                />
                {groupLabel}
              </button>
            )}
            {isOpen && (
              <ul className="flex flex-col gap-0.5" suppressHydrationWarning>
                {items.map(({ name: item, label, href }) => {
                  const active =
                    pathname === href || (item !== 'dashboard' && pathname.startsWith(`${href}/`));
                  const Icon = ICONS[item];
                  return (
                    <li key={item}>
                      <Link
                        href={href}
                        // The pages hold no data of the company, so loading all of them early is cheap.
                        prefetch
                        onClick={onNavigate}
                        aria-current={active ? 'page' : undefined}
                        title={narrow ? label : undefined}
                        aria-label={narrow ? label : undefined}
                        className={classes(
                          'relative isolate flex min-h-9 items-center gap-3 rounded-lg transition-colors',
                          narrow ? 'justify-center px-0' : 'px-3',
                          active
                            ? 'bg-accent-soft text-accent font-semibold'
                            : 'text-ink hover:bg-canvas font-medium',
                        )}
                      >
                        <PressedMark />
                        <Icon
                          aria-hidden
                          className={classes('size-4.5 shrink-0', !active && 'text-muted')}
                        />
                        {!narrow && <span className="truncate">{label}</span>}
                        {!narrow && item === 'alerts' && <AlertCount />}
                        {!narrow && item === 'messages' && <MessageCount />}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        );
      })}
    </nav>
  );
}
