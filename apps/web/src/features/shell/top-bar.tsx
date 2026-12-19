'use client';

import {
  ArrowLeftRight,
  Check,
  LogOut,
  Menu,
  MessageSquare,
  Monitor,
  Moon,
  Settings,
  Sun,
  UserRound,
  type LucideIcon,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { classes } from '@/components/classes';
import { Badge } from '@/components/feedback';
import { useCompany, useSession, useSignOut } from '@/features/auth/session';
import { useUnread } from '@/features/messages/queries';
import { setTheme, useThemeChoice, type ThemeChoice } from '@/lib/display';
import { useFormat } from '@/lib/format';
import { AlertBell } from './alert-bell';
import { Count, iconButton } from './icon-button';
import { TopBarSlot } from './top-bar-action';
import { usePopover } from './use-popover';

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

function MessageBubble() {
  const t = useTranslations('messages');
  const href = `/${useCompany().company.slug}/messages`;
  const isHere = usePathname() === href;
  return (
    <Link
      href={href}
      title={t('title')}
      aria-label={t('title')}
      aria-current={isHere ? 'page' : undefined}
      className={`${iconButton} aria-[current=page]:bg-accent-soft aria-[current=page]:text-accent`}
    >
      <MessageSquare aria-hidden className="size-5" />
      <Count count={useUnread()} label={t('waiting')} />
    </Link>
  );
}

const THEMES: readonly (readonly [ThemeChoice, LucideIcon])[] = [
  ['light', Sun],
  ['dark', Moon],
  ['system', Monitor],
];

function Account() {
  const t = useTranslations('account');
  const shell = useTranslations('shell');
  const items = useTranslations('navigation.items');
  const signOut = useSignOut();
  const roles = useTranslations('companies.roles');
  const themes = useTranslations('theme');
  const theme = useThemeChoice();
  const { user, company, can } = useCompany();
  const severalCompanies = (useSession().data?.companies.length ?? 0) > 1;
  const { box, isOpen, toggle, close } = usePopover();

  const row = 'hover:bg-hover flex min-h-10 w-full items-center gap-3 rounded-lg px-3 font-medium';
  return (
    <div ref={box} className="relative">
      <button
        type="button"
        aria-label={shell('account')}
        title={shell('account')}
        aria-expanded={isOpen}
        onClick={toggle}
        className="bg-accent text-accent-ink grid size-9 place-items-center rounded-full text-sm font-semibold"
      >
        {`${user.firstName.charAt(0)}${user.lastName.charAt(0)}`.toUpperCase()}
      </button>
      {isOpen && (
        <div className="border-line bg-surface absolute right-0 z-30 mt-2 w-72 rounded-xl border p-2 shadow-xl">
          <div className="border-line mb-2 border-b px-3 pt-1 pb-3">
            <p className="truncate font-semibold">{`${user.firstName} ${user.lastName}`}</p>
            <p className="text-muted truncate text-xs">{user.email}</p>
            <p className="mt-1.5 flex items-center gap-2">
              <span className="text-muted truncate text-xs">{company.name}</span>
              <Badge tone="accent">{company.jobTitle ?? roles(company.role)}</Badge>
            </p>
          </div>
          <Link href={`/${company.slug}/account`} className={row} onClick={close}>
            <UserRound aria-hidden className="text-muted size-4.5" />
            {t('profile')}
          </Link>
          {can('settings:view') && (
            <Link href={`/${company.slug}/settings`} className={row} onClick={close}>
              <Settings aria-hidden className="text-muted size-4.5" />
              {items('settings')}
            </Link>
          )}
          <fieldset className="border-line my-2 border-y py-2">
            <legend className="sr-only">{themes('title')}</legend>
            <p
              aria-hidden
              className="text-muted px-3 pb-1 text-[0.6875rem] font-semibold tracking-wider uppercase"
            >
              {t('appearance')}
            </p>
            {THEMES.map(([choice, Icon]) => (
              <label key={choice} className={classes(row, 'has-focus-visible:outline-2')}>
                <input
                  type="radio"
                  name="account-theme"
                  className="sr-only"
                  checked={theme === choice}
                  onChange={() => setTheme(choice)}
                />
                <Icon aria-hidden className="text-muted size-4.5" />
                {choice === 'system' ? t('matchSystem') : themes(choice)}
                {theme === choice && <Check aria-hidden className="text-accent ml-auto size-4" />}
              </label>
            ))}
          </fieldset>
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
  const shell = useTranslations('shell');
  const { company, can } = useCompany();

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
        <span className="ml-1.5">
          <Account />
        </span>
      </div>
    </header>
  );
}
