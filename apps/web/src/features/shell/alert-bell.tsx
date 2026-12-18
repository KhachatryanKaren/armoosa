'use client';

import type { AlertKind } from '@armoosa/domain';
import {
  Bell,
  CalendarClock,
  CheckCheck,
  Clock,
  ClockAlert,
  Gauge,
  Hourglass,
  MailWarning,
  MapPinOff,
  Settings,
  ShieldAlert,
  Timer,
  Undo2,
  Volume2,
  VolumeX,
  type LucideIcon,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import Link from 'next/link';
import { Button, buttonClasses } from '@/components/button';
import { classes } from '@/components/classes';
import { Notice } from '@/components/feedback';
import { setAlertSound, useAlertSound } from '@/features/alerts/alert-sound';
import { toneOf } from '@/features/alerts/alerts-page';
import { useAlerts } from '@/features/alerts/queries';
import { useUnreadAlerts } from '@/features/alerts/read-alerts';
import { useAlertText } from '@/features/alerts/use-alert-text';
import { useCompany } from '@/features/auth/session';
import { agoText } from '@/lib/format';
import { useErrorText } from '@/lib/use-error-text';
import { Count, iconButton } from './icon-button';
import { usePopover } from './use-popover';

const ICONS: Readonly<Record<AlertKind, LucideIcon>> = {
  PROBLEM: ShieldAlert,
  STILL_LATE: ClockAlert,
  LATE: Clock,
  APPOINTMENT_RISK: CalendarClock,
  READY_WAIT: Hourglass,
  SPEED: Gauge,
  NOT_READ: MailWarning,
  PICKUP_SOON: Timer,
  WAY_BACK: Undo2,
  WILL_CALL: Clock,
  NO_LOCATION: MapPinOff,
};

/** The open alerts on every page, without leaving it. */
export function AlertBell() {
  const t = useTranslations('alerts');
  const { box, isOpen, toggle, close } = usePopover();
  const unread = useUnreadAlerts();

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        title={t('title')}
        aria-label={t('title')}
        aria-expanded={isOpen}
        className={`${iconButton} aria-expanded:bg-accent-soft aria-expanded:text-accent`}
        onClick={toggle}
      >
        <Bell aria-hidden className="size-5" />
        <Count count={unread.count} label={t('unread')} />
      </button>
      {isOpen && <AlertList {...unread} onClose={close} />}
    </div>
  );
}

function AlertList({
  rows,
  count,
  markRead,
  markAllRead,
  onClose,
}: ReturnType<typeof useUnreadAlerts> & { readonly onClose: () => void }) {
  const t = useTranslations('alerts');
  const locale = useLocale();
  const errorText = useErrorText();
  const textOf = useAlertText();
  const alerts = useAlerts();
  const { company, can } = useCompany();
  const hasSound = useAlertSound();
  const SoundIcon = hasSound ? Volume2 : VolumeX;

  return (
    <section
      aria-label={t('title')}
      className="border-line bg-surface fixed inset-x-3 top-15 z-30 flex max-h-[calc(100dvh-5rem)] flex-col overflow-hidden rounded-xl border shadow-xl sm:absolute sm:inset-x-auto sm:top-full sm:right-0 sm:mt-2 sm:max-h-[min(36rem,calc(100dvh-5rem))] sm:w-[25rem]"
    >
      <header className="border-line flex items-center gap-1 border-b py-2 pr-2 pl-4">
        <h2 className="mr-auto text-base font-semibold">{t('title')}</h2>
        <Button
          variant="quiet"
          aria-pressed={hasSound}
          title={t('sound')}
          onClick={() => setAlertSound(!hasSound)}
        >
          <SoundIcon aria-hidden className={classes('size-4', hasSound && 'text-accent')} />
          <span className="max-sm:sr-only">{t(hasSound ? 'soundOn' : 'soundOff')}</span>
        </Button>
        <Button variant="quiet" disabled={count === 0} onClick={markAllRead}>
          <CheckCheck aria-hidden className="size-4" />
          {t('readAll')}
        </Button>
        {can('settings:view') && (
          <Link
            href={`/${company.slug}/settings?tab=alerts`}
            title={t('settings')}
            aria-label={t('settings')}
            className={buttonClasses('quiet', 'size-9 shrink-0')}
            onClick={onClose}
          >
            <Settings aria-hidden className="size-4" />
          </Link>
        )}
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {alerts.isError && <Notice tone="danger">{errorText(alerts.error)}</Notice>}
        {alerts.data !== undefined && rows.length === 0 && (
          <p className="text-muted px-4 py-10 text-center">{t('none')}</p>
        )}
        <ul className="divide-line divide-y">
          {rows.map(({ alert, key, isUnread }) => {
            const { title, name, text, href } = textOf(alert);
            const Icon = ICONS[alert.kind];
            return (
              <li key={key}>
                <Link
                  href={href}
                  prefetch={false}
                  className="hover:bg-canvas flex gap-3 px-4 py-3"
                  onClick={() => {
                    markRead(key);
                    onClose();
                  }}
                >
                  <span
                    aria-hidden
                    className={classes(
                      'grid size-8 shrink-0 place-items-center rounded-lg',
                      toneOf(alert) === 'danger'
                        ? 'bg-danger-soft text-danger'
                        : 'bg-warning-soft text-warning',
                    )}
                  >
                    <Icon className="size-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className={classes('block', isUnread && 'font-semibold')}>{title}</span>
                    <span className="block break-words">
                      {name === '' ? text : t('line', { name, text })}
                    </span>
                    <span className="text-muted block text-xs">
                      {agoText(locale, alert.moment)}
                    </span>
                  </span>
                  {isUnread && (
                    <span
                      role="img"
                      aria-label={t('unread')}
                      className="bg-accent mt-1.5 size-2 shrink-0 rounded-full"
                    />
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
      <footer className="border-line border-t p-2 text-center">
        <Link
          href={`/${company.slug}/alerts`}
          className="link inline-block px-3 py-1.5"
          onClick={onClose}
        >
          {t('all')}
        </Link>
      </footer>
    </section>
  );
}
