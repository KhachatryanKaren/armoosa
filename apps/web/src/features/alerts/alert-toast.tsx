'use client';

import { X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Button, buttonClasses } from '@/components/button';
import { Badge } from '@/components/feedback';
import { useCompany } from '@/features/auth/session';
import { soundFor, useAlertSound } from './alert-sound';
import { toneOf } from './alerts-page';
import { alertKey, useAlerts, useMyOpenAlerts } from './queries';
import { useAlertText } from './use-alert-text';

/** Tells about a new alert on every page. What was there at the start is only counted in the menu. */
export function AlertToast() {
  const t = useTranslations('alerts');
  const { company } = useCompany();
  const textOf = useAlertText();
  const pathname = usePathname();
  const isLoaded = useAlerts().data !== undefined;
  const open = useMyOpenAlerts();
  const [known, setKnown] = useState<ReadonlySet<string> | null>(null);
  const page = `/${company.slug}/alerts`;

  if (isLoaded && known === null) {
    setKnown(new Set(open.map(alertKey)));
  }
  const fresh = known === null ? [] : open.filter((alert) => !known.has(alertKey(alert)));
  const [first] = fresh;
  const hasSound = useAlertSound();
  const freshKeys = fresh.map(alertKey).join('\n');
  useEffect(() => {
    if (hasSound && freshKeys !== '') {
      soundFor(freshKeys.split('\n'));
    }
  }, [hasSound, freshKeys]);

  // The page of the alerts shows them already.
  if (first === undefined || pathname === page) {
    return null;
  }
  const { title, name, text } = textOf(first);
  const close = () => setKnown(new Set([...(known ?? []), ...fresh.map(alertKey)]));

  return (
    <section
      role="alert"
      className="border-line bg-surface fixed inset-x-4 bottom-4 z-20 flex flex-col gap-2 rounded-lg border p-4 shadow-lg sm:left-auto sm:w-96 print:hidden"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <Badge tone={toneOf(first)}>{title}</Badge>
          <span className="font-semibold">{name}</span>
        </div>
        <Button
          variant="quiet"
          iconOnly
          aria-label={t('close')}
          className="-mt-2 -mr-2"
          onClick={close}
        >
          <X aria-hidden className="size-4" />
        </Button>
      </div>
      <p>{text}</p>
      <div className="flex items-center justify-between gap-3">
        <span className="text-muted">
          {fresh.length > 1 && t('more', { count: fresh.length - 1 })}
        </span>
        <Link href={page} onClick={close} className={buttonClasses('primary', 'min-h-9 px-3.5')}>
          {t('open')}
        </Link>
      </div>
    </section>
  );
}
