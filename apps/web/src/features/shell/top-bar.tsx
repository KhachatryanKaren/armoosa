'use client';

import {
  ArrowLeftRight,
  Bell,
  Check,
  LogOut,
  Menu,
  MessageSquare,
  Moon,
  Settings,
  Sun,
  UserRound,
  type LucideIcon,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { useMyOpenAlerts } from '@/features/alerts/queries';
import { useCompany, useSession, useSignOut } from '@/features/auth/session';
import { useUnread } from '@/features/messages/queries';
import { setTheme, useTheme } from '@/lib/display';
import { useFormat } from '@/lib/format';
import { TopBarSlot } from './top-bar-action';

const iconButton =
  'text-muted hover:bg-canvas hover:text-ink relative grid size-9 shrink-0 place-items-center rounded-lg transition-colors';

/** For example `Los Angeles` from `America/Los_Angeles`. */
const cityOf = (timezone: string): string => timezone.split('/').at(-1)?.replaceAll('_', ' ') ?? '';

/** The time of the company, which can be another one than the time of this computer. */
function Clock() {
  const t = useTranslations('shell');
  const format = useFormat();
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    const tick = () => setNow(new Date());
    tick();
    const timer = setInterval(tick, 15_000);
    return () => clearInterval(timer);
  }, []);
  return (
    <span title={t('time')} className="ml-2 font-semibold tabular-nums max-sm:hidden">
      {now === null ? '' : format.time(now.toISOString())}
    </span>
  );
}

interface CountedLinkProps {
  readonly page: 'alerts' | 'messages';
  readonly icon: LucideIcon;
  readonly count: number;
}

function CountedLink({ page, icon: Icon, count }: CountedLinkProps) {
  const t = useTranslations('shell');
  const href = `/${useCompany().company.slug}/${page}`;
  const isHere = usePathname() === href;
  return (
    <Link
      href={href}
      title={t(page)}
      aria-label={t(page)}
      aria-current={isHere ? 'page' : undefined}
      className={`${iconButton} aria-[current=page]:bg-accent-soft aria-[current=page]:text-accent`}
    >
      <Icon aria-hidden className="size-5" />
      {count > 0 && (
        <span className="bg-danger text-surface absolute -top-0.5 -right-1 min-w-5 rounded-full px-1 text-center text-[0.6875rem] leading-5 font-bold tabular-nums">
          {count > 9 ? '9+' : count}
        </span>
      )}
    </Link>
  );
}

const AlertBell = () => <CountedLink page="alerts" icon={Bell} count={useMyOpenAlerts().length} />;
const MessageBubble = () => (
  <CountedLink page="messages" icon={MessageSquare} count={useUnread()} />
);

function Account() {
  const t = useTranslations('account');
  const shell = useTranslations('shell');
  const items = useTranslations('navigation.items');
  const signOut = useSignOut();
  const theme = useTheme();
  const { user, company, can } = useCompany();
  const severalCompanies = (useSession().data?.companies.length ?? 0) > 1;
  const [isOpen, setIsOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    const close = (event: Event) => {
      if (
        event instanceof KeyboardEvent
          ? event.key === 'Escape'
          : !box.current?.contains(event.target as Node)
      ) {
        setIsOpen(false);
      }
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', close);
    };
  }, [isOpen]);

  const row = 'hover:bg-canvas flex min-h-10 w-full items-center gap-3 rounded-lg px-3 font-medium';
  return (
    <div ref={box} className="relative">
      <button
        type="button"
        aria-label={shell('account')}
        title={shell('account')}
        aria-expanded={isOpen}
        onClick={() => setIsOpen(!isOpen)}
        className="bg-accent text-accent-ink grid size-9 place-items-center rounded-full text-sm font-semibold"
      >
        {`${user.firstName.charAt(0)}${user.lastName.charAt(0)}`.toUpperCase()}
      </button>
      {isOpen && (
        <div className="border-line bg-surface absolute right-0 z-30 mt-2 w-72 rounded-xl border p-2 shadow-xl">
          <div className="border-line mb-2 border-b px-3 pt-1 pb-3">
            <p className="truncate font-semibold">{`${user.firstName} ${user.lastName}`}</p>
            {company.jobTitle !== null && <p className="truncate text-xs">{company.jobTitle}</p>}
            <p className="text-muted truncate text-xs">{user.email}</p>
          </div>
          <Link href={`/${company.slug}/account`} className={row} onClick={() => setIsOpen(false)}>
            <UserRound aria-hidden className="text-muted size-4.5" />
            {t('profile')}
          </Link>
          {can('settings:view') && (
            <Link
              href={`/${company.slug}/settings`}
              className={row}
              onClick={() => setIsOpen(false)}
            >
              <Settings aria-hidden className="text-muted size-4.5" />
              {items('settings')}
            </Link>
          )}
          <div className="border-line my-2 border-t px-3 pt-2">
            <p className="text-muted text-[0.6875rem] font-semibold tracking-wider uppercase">
              {t('appearance')}
            </p>
            <div className="mt-1.5 flex gap-1">
              {(['light', 'dark'] as const).map((choice) => (
                <button
                  key={choice}
                  type="button"
                  aria-pressed={theme === choice}
                  className="hover:bg-canvas aria-pressed:bg-accent-soft aria-pressed:text-accent flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-lg font-medium"
                  onClick={() => setTheme(choice)}
                >
                  {theme === choice && <Check aria-hidden className="size-4" />}
                  {t(`themes.${choice}`)}
                </button>
              ))}
            </div>
          </div>
          {severalCompanies && (
            <Link href="/companies" className={row}>
              <ArrowLeftRight aria-hidden className="text-muted size-4.5" />
              {t('switch')}
            </Link>
          )}
          <button type="button" className={row} onClick={() => void signOut()}>
            <LogOut aria-hidden className="text-muted size-4.5" />
            {t('signOut')}
          </button>
        </div>
      )}
    </div>
  );
}

/** The bar over every page: where you are, the time there, alerts and your account. */
export function TopBar({ onMenu }: { onMenu: () => void }) {
  const t = useTranslations('account');
  const shell = useTranslations('shell');
  const theme = useTheme();
  const { company, can } = useCompany();
  const nextTheme = theme === 'dark' ? 'light' : 'dark';
  const ThemeIcon = theme === 'dark' ? Sun : Moon;

  return (
    <header className="border-line bg-surface sticky top-0 z-20 flex h-14 items-center gap-3 border-b px-4 md:px-6 print:hidden">
      <button
        type="button"
        aria-label={shell('menu')}
        className={`${iconButton} -ml-2 md:hidden`}
        onClick={onMenu}
      >
        <Menu aria-hidden className="size-5" />
      </button>
      <p className="min-w-0 truncate">
        <span className="font-semibold">{company.name}</span>
        <span className="text-muted max-sm:hidden">
          <span aria-hidden className="text-line mx-2">
            /
          </span>
          {cityOf(company.timezone)}
        </span>
      </p>
      <div className="ml-auto flex items-center gap-1.5">
        <TopBarSlot />
        <Clock />
        <span aria-hidden className="bg-line mx-2 h-6 w-px max-sm:hidden" />
        <MessageBubble />
        {can('dispatch:view') && <AlertBell />}
        <button
          type="button"
          title={t(`theme.${nextTheme}`)}
          aria-label={t(`theme.${nextTheme}`)}
          className={iconButton}
          onClick={() => setTheme(nextTheme)}
        >
          <ThemeIcon aria-hidden className="size-5" />
        </button>
        <span className="ml-1.5">
          <Account />
        </span>
      </div>
    </header>
  );
}
