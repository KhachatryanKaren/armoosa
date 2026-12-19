'use client';

import { useTranslations } from 'next-intl';
import { Page, Panel } from '@/components/layout';
import { ThemeSwitch } from '@/components/theme-switch';
import { ChangeName } from './change-name';
import { ChangePassword } from './change-password';
import { DeviceList } from './device-list';
import { JobTitle } from './job-title';
import { TextSizeChoice } from './text-size';
import { TwoStepSettings } from './two-step-settings';

/** Name and login of the signed-in person. They are the same in all of their companies. */
export function AccountPage() {
  const t = useTranslations('accountPage');
  const theme = useTranslations('theme');
  const fieldNames = useTranslations('fields');
  return (
    <Page title={t('title')} text={t('text')}>
      <Panel className="p-5">
        <ChangeName />
      </Panel>
      <Panel className="p-5">
        <h2 className="mb-3 font-semibold">{fieldNames('jobTitle')}</h2>
        <JobTitle />
      </Panel>
      <Panel className="p-5">
        <h2 className="mb-3 font-semibold">{t('textSize')}</h2>
        <TextSizeChoice />
      </Panel>
      <Panel className="p-5">
        <h2 className="mb-3 font-semibold">{theme('title')}</h2>
        <p className="text-muted mb-3">{theme('text')}</p>
        <ThemeSwitch />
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
