'use client';

import { useTranslations } from 'next-intl';
import { Panel } from '@/components/layout';
import { IdentityForm } from '@/features/account/identity-form';
import { useCompany } from '@/features/auth/session';

/** Asks for the password again, so nobody reads the history on a computer left open. */
export function OpenHistory({ onOpened }: { onOpened: () => Promise<void> }) {
  const t = useTranslations('audit');
  const { path } = useCompany();
  return (
    <Panel className="p-5">
      <IdentityForm
        url={path('audit/open')}
        text={t('openText')}
        submit={t('open')}
        onDone={onOpened}
      />
    </Panel>
  );
}
