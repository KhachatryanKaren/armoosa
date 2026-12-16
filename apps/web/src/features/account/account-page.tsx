'use client';

import { useTranslations } from 'next-intl';
import { Page, Panel } from '@/components/layout';
import { useCompany } from '@/features/auth/session';
import { ChangePassword } from './change-password';
import { DeviceList } from './device-list';
import { TwoStepSettings } from './two-step-settings';

/** The login of the signed-in person. It is the same in all of their companies. */
export function AccountPage() {
  const t = useTranslations('accountPage');
  const { user } = useCompany();
  return (
    <Page title={t('title')} text={t('text')}>
      <Panel className="p-5">
        <p className="font-medium">{`${user.firstName} ${user.lastName}`}</p>
        <p className="text-muted break-all">{user.email}</p>
      </Panel>
      <Panel className="p-5">
        <h2 className="mb-3 font-semibold">{t('twoStep')}</h2>
        <TwoStepSettings />
      </Panel>
      <Panel className="p-5">
        <h2 className="mb-3 font-semibold">{t('password')}</h2>
        <ChangePassword />
      </Panel>
      <Panel className="p-5">
        <h2 className="mb-3 font-semibold">{t('devices')}</h2>
        <DeviceList />
      </Panel>
    </Page>
  );
}
