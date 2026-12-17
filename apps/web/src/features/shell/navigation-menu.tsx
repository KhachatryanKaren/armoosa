'use client';

import {
  BellRing,
  Building2,
  Bus,
  CalendarClock,
  ChartColumn,
  ClipboardCheck,
  FileCheck2,
  FileHeart,
  FileText,
  History,
  IdCard,
  LayoutDashboard,
  ListChecks,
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
import { classes } from '@/components/classes';
import { AlertCount } from '@/features/alerts/alert-count';
import { useCompany } from '@/features/auth/session';
import { NAVIGATION, type PageName } from './navigation';

const ICONS: Readonly<Record<PageName, LucideIcon>> = {
  dashboard: LayoutDashboard,
  dispatch: SquareKanban,
  alerts: BellRing,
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

export function NavigationMenu({ onNavigate }: { onNavigate?: () => void }) {
  const t = useTranslations('navigation');
  const pathname = usePathname();
  const { company, can } = useCompany();

  const groups = NAVIGATION.map((group) => ({
    ...group,
    items: group.items.filter(({ permission }) => permission === undefined || can(permission)),
  })).filter(({ items }) => items.length > 0);

  return (
    <nav aria-label={t('label')} className="flex flex-col gap-5">
      {groups.map(({ name, items }) => (
        <div key={name}>
          <p className="text-muted mb-1 px-3 text-xs font-medium">{t(`groups.${name}`)}</p>
          <ul className="flex flex-col gap-0.5">
            {items.map(({ name: item }) => {
              const href = `/${company.slug}${item === 'dashboard' ? '' : `/${item}`}`;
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
                    className={classes(
                      'relative isolate flex min-h-9 items-center gap-3 rounded-lg px-3 transition-colors',
                      active
                        ? 'bg-accent-soft font-semibold'
                        : 'text-muted hover:bg-canvas hover:text-ink font-medium',
                    )}
                  >
                    <PressedMark />
                    <Icon aria-hidden className="size-4.5 shrink-0" />
                    <span className="truncate">{t(`items.${item}`)}</span>
                    {item === 'alerts' && <AlertCount />}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}
