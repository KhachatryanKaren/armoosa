'use client';

import { useTranslations } from 'next-intl';
import { usePathname, useSearchParams } from 'next/navigation';
import { EmptyState } from '@/components/feedback';
import { Tabs } from '@/components/tabs';
import { useCompany } from '@/features/auth/session';
import { DayChecks } from './day-checks';
import { FormsPage } from './forms-page';
import { SavedChecks } from './saved-checks';

const PARTS = { today: DayChecks, reports: SavedChecks, forms: FormsPage } as const;
type Part = keyof typeof PARTS;

export function InspectionsPage() {
  const t = useTranslations('inspections');
  const records = useTranslations('records');
  const { can } = useCompany();
  const pathname = usePathname();
  const asked = useSearchParams().get('tab');

  if (!can('vehicles:view')) {
    return <EmptyState title={records('noAccessTitle')} text={records('noAccessText')} />;
  }
  // The first one shows runs, which not everybody may see.
  const names = (Object.keys(PARTS) as Part[]).filter(
    (name) => name !== 'today' || can('runs:view'),
  );
  const current = names.find((name) => name === asked) ?? names[0] ?? 'reports';
  const OpenPart = PARTS[current];
  return (
    <OpenPart
      tabs={
        <Tabs
          label={t('title')}
          current={current}
          tabs={names.map((name) => ({
            name,
            label: t(`tabs.${name}`),
            href: name === names[0] ? pathname : `${pathname}?tab=${name}`,
          }))}
        />
      }
    />
  );
}
