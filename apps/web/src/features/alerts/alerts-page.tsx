'use client';

import type { Alert } from '@armoosa/contracts';
import { Phone } from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useState } from 'react';
import { Button, buttonClasses } from '@/components/button';
import { Badge, EmptyState, Notice, Skeleton, type Tone } from '@/components/feedback';
import { Checkbox } from '@/components/field';
import { Page, Panel } from '@/components/layout';
import { useCompany } from '@/features/auth/session';
import { phoneText, useFormat } from '@/lib/format';
import { useErrorText } from '@/lib/use-error-text';
import { setAlertSound, useAlertSound } from './alert-sound';
import { alertKey, useAlerts, useHandleAlert, useMyOpenAlerts } from './queries';
import { useAlertText } from './use-alert-text';

const DANGERS: readonly Alert['kind'][] = ['PROBLEM', 'STILL_LATE', 'LATE', 'APPOINTMENT_RISK'];
export const toneOf = ({ kind }: Alert): Tone => (DANGERS.includes(kind) ? 'danger' : 'warning');

export function AlertsPage() {
  const t = useTranslations('alerts');
  const dispatch = useTranslations('dispatch');
  const records = useTranslations('records');
  const errorText = useErrorText();
  const { can } = useCompany();
  const [onlyMine, setOnlyMine] = useState(false);
  const alerts = useAlerts();
  const mine = useMyOpenAlerts();
  const hasSound = useAlertSound();

  if (!can('dispatch:view')) {
    return <EmptyState title={records('noAccessTitle')} text={records('noAccessText')} />;
  }
  const open = onlyMine ? mine : (alerts.data ?? []).filter(({ handled }) => handled === null);
  const handled = (alerts.data ?? []).filter((alert) => alert.handled !== null);

  return (
    <Page title={t('title')} text={t('pageText')}>
      <div className="flex flex-col items-start">
        <Checkbox
          label={dispatch('onlyMine')}
          checked={onlyMine}
          onChange={({ target }) => setOnlyMine(target.checked)}
        />
        <Checkbox
          label={t('sound')}
          checked={hasSound}
          aria-describedby="sound-hint"
          onChange={({ target }) => setAlertSound(target.checked)}
        />
        <p id="sound-hint" className="text-muted max-w-prose pl-6.5 text-xs">
          {t('soundHint')}
        </p>
      </div>
      {alerts.isError && <Notice tone="danger">{errorText(alerts.error)}</Notice>}
      <Panel>
        {alerts.isPending && <Skeleton />}
        {alerts.data !== undefined && open.length === 0 && (
          <EmptyState title={t('none')} text={t('noneText')} />
        )}
        <ul className="divide-line divide-y">
          {open.map((alert) => (
            <AlertRow key={alertKey(alert)} alert={alert} />
          ))}
        </ul>
      </Panel>
      {handled.length > 0 && (
        <Panel>
          <h2 className="border-line border-b px-4 py-3 font-semibold">{t('handled')}</h2>
          <ul className="divide-line divide-y">
            {handled.map((alert) => (
              <AlertRow key={alertKey(alert)} alert={alert} />
            ))}
          </ul>
        </Panel>
      )}
    </Page>
  );
}

function AlertRow({ alert }: { alert: Alert }) {
  const t = useTranslations('alerts');
  const format = useFormat();
  const errorText = useErrorText();
  const { can } = useCompany();
  const { title, name, text, details, href } = useAlertText()(alert);
  const handle = useHandleAlert();
  const { handled, run, trip } = alert;
  const phones = [
    ...(run?.driverPhone == null ? [] : ([{ who: 'callDriver', phone: run.driverPhone }] as const)),
    ...(trip?.memberPhone == null
      ? []
      : ([{ who: 'callPassenger', phone: trip.memberPhone }] as const)),
  ];

  return (
    <li className="flex flex-col gap-2 px-4 py-3.5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Badge tone={handled === null ? toneOf(alert) : 'neutral'}>{title}</Badge>
        <Link href={href} className="font-semibold hover:underline">
          {name}
        </Link>
        <span className="text-muted">{details}</span>
      </div>
      <p>{text}</p>
      {handled !== null && (
        <p className="text-muted">
          {t('handledBy', { name: handled.by, time: format.time(handled.at) })}
        </p>
      )}
      {handle.isError && <Notice tone="danger">{errorText(handle.error)}</Notice>}
      {handled === null && (
        <div className="flex flex-wrap gap-2">
          {can('dispatch:edit') && (
            <Button busy={handle.isPending} onClick={() => handle.mutate(alert)}>
              {t('handle')}
            </Button>
          )}
          {phones.map(({ who, phone }) => (
            <a
              key={who}
              href={`tel:${phone}`}
              title={phoneText(phone)}
              className={buttonClasses('quiet', 'min-h-9 px-3')}
            >
              <Phone aria-hidden className="size-4" />
              {t(who)}
            </a>
          ))}
        </div>
      )}
    </li>
  );
}
