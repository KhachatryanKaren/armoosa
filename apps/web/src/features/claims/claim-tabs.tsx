'use client';

import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { classes } from '@/components/classes';
import { Notice } from '@/components/feedback';
import { useCompany } from '@/features/auth/session';

const TABS = { batches: '', new: '/new', setup: '/setup' } as const;
type ClaimTab = keyof typeof TABS;

export function ClaimTabs({ current }: { current: ClaimTab }) {
  const t = useTranslations('claims');
  const { can, company } = useCompany();
  const shown = (Object.keys(TABS) as ClaimTab[]).filter(
    (name) => name !== 'new' || can('claims:edit'),
  );

  return (
    <nav aria-label={t('title')} className="border-line flex overflow-x-auto border-b">
      {shown.map((name) => (
        <Link
          key={name}
          href={`/${company.slug}/claims${TABS[name]}`}
          aria-current={name === current ? 'page' : undefined}
          className={classes(
            'border-b-2 px-3 py-2 font-semibold whitespace-nowrap transition-colors',
            name === current
              ? 'border-accent text-accent'
              : 'text-muted hover:text-ink border-transparent',
          )}
        >
          {t(`tabs.${name}`)}
        </Link>
      ))}
    </nav>
  );
}

export function SetupIncomplete() {
  const t = useTranslations('claims');
  const { company } = useCompany();
  return (
    <Notice tone="warning">
      {t('setupIncomplete')}{' '}
      <Link href={`/${company.slug}/claims/setup`} className="link">
        {t('openSetup')}
      </Link>
    </Notice>
  );
}
