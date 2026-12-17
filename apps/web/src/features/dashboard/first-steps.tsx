'use client';

import type { FirstStep, Overview } from '@armoosa/contracts';
import { Check } from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { classes } from '@/components/classes';
import { Panel } from '@/components/layout';
import { useCompany } from '@/features/auth/session';

const PAGES: Record<FirstStep, string> = {
  COMPANY: 'settings',
  PAYERS: 'payers?tab=rateSchedules',
  MEMBERS: 'members',
  DRIVERS: 'drivers',
  VEHICLES: 'vehicles',
  TRIPS: 'trips?open=new',
};
const CAN_IMPORT = new Set<FirstStep>(['MEMBERS', 'DRIVERS', 'VEHICLES']);

/** A new company sees only zeros, so it is told where to begin. */
export function FirstSteps({ steps }: { steps: NonNullable<Overview['firstSteps']> }) {
  const t = useTranslations('dashboard.firstSteps');
  const { company } = useCompany();
  return (
    <Panel>
      <header className="border-line border-b px-4 py-3">
        <h2 className="font-semibold">{t('title')}</h2>
        <p className="text-muted">{t('text')}</p>
      </header>
      <ol className="divide-line divide-y">
        {steps.map(({ name, isDone }, index) => (
          <li key={name} className="hover:bg-canvas/60 relative flex items-start gap-3.5 px-4 py-3">
            <span
              className={classes(
                'mt-0.5 grid size-6 shrink-0 place-items-center rounded-full text-xs font-semibold tabular-nums',
                isDone ? 'bg-accent text-surface' : 'bg-accent-soft text-accent',
              )}
            >
              {isDone ? (
                <Check role="img" aria-label={t('done')} className="size-3.5" />
              ) : (
                index + 1
              )}
            </span>
            <div>
              <Link
                href={`/${company.slug}/${PAGES[name]}`}
                className="font-medium after:absolute after:inset-0"
              >
                {t(`steps.${name}.title`)}
              </Link>
              <p className="text-muted">
                {t(`steps.${name}.text`)}
                {CAN_IMPORT.has(name) && ` ${t('import')}`}
              </p>
            </div>
          </li>
        ))}
      </ol>
    </Panel>
  );
}
