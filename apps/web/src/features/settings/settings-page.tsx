'use client';

import { companySettingsSchema, type CompanySettings } from '@armoosa/contracts';
import { US_STATES } from '@armoosa/domain';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import type { ReactNode } from 'react';
import { Button } from '@/components/button';
import { classes } from '@/components/classes';
import { EmptyState, Notice, Skeleton } from '@/components/feedback';
import {
  Checkbox,
  FieldNote,
  fieldAria,
  Input,
  Select,
  Switch,
  Textarea,
} from '@/components/field';
import { Page, Panel } from '@/components/layout';
import { useCompany } from '@/features/auth/session';
import { api } from '@/lib/api-client';
import { useErrorText, useFieldErrorText } from '@/lib/use-error-text';
import { useZodForm } from '@/lib/use-zod-form';
import { timezones } from './timezones';

const CURRENCIES = ['USD', 'CAD', 'EUR', 'GBP', 'AMD'];

type Name = keyof CompanySettings;
type NumberName = Extract<
  Name,
  | 'pickupWindowMinutes'
  | 'dwellMinutes'
  | 'willCallExpiryHours'
  | 'lateCancelHours'
  | 'onTimeToleranceMinutes'
  | 'noShowWaitMinutes'
  | 'pickupSoonMinutes'
  | 'appointmentRiskMinutes'
  | 'lateRepeatMinutes'
  | 'willCallWaitMinutes'
  | 'speedLimit'
  | 'runDaysAhead'
>;

/** Which fields each tab holds, so a tab with a problem can be marked. */
const TABS = {
  general: [
    'name',
    'timezone',
    'currency',
    'distanceUnit',
    'serviceStates',
    'pickupWindowMinutes',
    'dwellMinutes',
    'willCallExpiryHours',
    'lateCancelHours',
    'onTimeToleranceMinutes',
    'runDaysAhead',
    'allowFinishedTripCorrection',
  ],
  alerts: [
    'pickupSoonMinutes',
    'appointmentRiskMinutes',
    'lateRepeatMinutes',
    'willCallWaitMinutes',
    'noShowWaitMinutes',
  ],
  driver: ['tripOdometer', 'speedLimit'],
  billing: ['billingAddress', 'paymentInstructions', 'billingPhone', 'billingEmail', 'taxId'],
  security: ['twoStepRequired'],
} as const satisfies Record<string, readonly Name[]>;
type Tab = keyof typeof TABS;
const TAB_NAMES = Object.keys(TABS) as Tab[];

export function SettingsPage() {
  const t = useTranslations('settings');
  const records = useTranslations('records');
  const errorText = useErrorText();
  const { path, can } = useCompany();
  const url = path('settings');
  const mayView = can('settings:view');
  const settings = useQuery({
    queryKey: [url],
    enabled: mayView,
    queryFn: () => api.get(url, companySettingsSchema),
    refetchOnWindowFocus: false,
  });

  if (!mayView) {
    return <EmptyState title={records('noAccessTitle')} text={records('noAccessText')} />;
  }
  return (
    <Page title={t('title')} text={t('text')}>
      {settings.isError && <Notice tone="danger">{errorText(settings.error)}</Notice>}
      {settings.isPending && <Skeleton />}
      {settings.data !== undefined && <SettingsForm url={url} saved={settings.data} />}
    </Page>
  );
}

function SettingsForm({ url, saved }: { url: string; saved: CompanySettings }) {
  const t = useTranslations('settings');
  const errorText = useErrorText();
  const fieldError = useFieldErrorText();
  const client = useQueryClient();
  const pathname = usePathname();
  const router = useRouter();
  const asked = useSearchParams().get('tab');
  const tab = TAB_NAMES.find((name) => name === asked) ?? 'general';
  const { can, company } = useCompany();
  const mayEdit = can('settings:edit');
  const { register, handleSubmit, formState, reset, showApiProblems } = useZodForm<
    CompanySettings,
    CompanySettings
  >({ schema: companySettingsSchema, defaultValues: saved });
  const save = useMutation({
    mutationFn: (input: CompanySettings) => api.submit('PUT', url, input, companySettingsSchema),
    onSuccess: async (result) => {
      reset(result);
      client.setQueryData([url], result);
      // The name, timezone and currency are also part of the session.
      await client.invalidateQueries({ queryKey: ['session'] });
    },
    onError: showApiProblems,
  });
  const zones = timezones(saved.timezone);
  const problem = (name: Name) => fieldError(formState.errors[name]?.message);
  const hasProblem = (name: Tab) =>
    TABS[name].some((field: Name) => formState.errors[field] !== undefined);
  const show = (name: Tab) =>
    router.replace(name === 'general' ? pathname : `${pathname}?tab=${name}`, { scroll: false });

  const numberRow = (name: NumberName) => (
    <Row
      key={name}
      id={name}
      label={t(`rule.${name}`)}
      hint={t(`ruleHint.${name}`)}
      error={problem(name)}
      width="sm:w-28"
    >
      <Input
        type="number"
        className="text-right tabular-nums"
        {...fieldAria(name, problem(name), t(`ruleHint.${name}`))}
        {...register(name, { valueAsNumber: true })}
      />
    </Row>
  );

  return (
    <form
      noValidate
      className="flex flex-col gap-5"
      onSubmit={(event) =>
        void handleSubmit(
          (input) => save.mutate(input),
          (errors) => {
            // The first tab with a problem, so the person sees what to fix.
            const first = TAB_NAMES.find((name) =>
              TABS[name].some((field: Name) => errors[field] !== undefined),
            );
            if (first !== undefined) {
              show(first);
            }
          },
        )(event)
      }
    >
      <nav
        aria-label={t('title')}
        className="border-line bg-surface flex max-w-full gap-1 self-start overflow-x-auto rounded-xl border p-1"
      >
        {TAB_NAMES.map((name) => (
          <Link
            key={name}
            href={name === 'general' ? pathname : `${pathname}?tab=${name}`}
            scroll={false}
            aria-current={name === tab ? 'page' : undefined}
            className={classes(
              'flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold whitespace-nowrap transition-colors',
              name === tab
                ? 'bg-accent text-accent-ink'
                : 'text-muted hover:bg-canvas hover:text-ink',
            )}
          >
            {t(`tabs.${name}`)}
            {hasProblem(name) && (
              <span className="bg-danger size-2 rounded-full">
                <span className="sr-only">{` ${t('hasProblem')}`}</span>
              </span>
            )}
          </Link>
        ))}
      </nav>
      <fieldset disabled={!mayEdit} className="contents">
        {/* Every tab stays in the form, so one save keeps the values of all of them. */}
        <div hidden={tab !== 'general'} className="flex flex-col gap-5">
          <Card title={t('cards.regional')} text={t('cards.regionalText')}>
            <Row id="name" label={t('name')} required error={problem('name')}>
              <Input {...fieldAria('name', problem('name'))} {...register('name')} />
            </Row>
            <Row id="timezone" label={t('timezone')} error={problem('timezone')}>
              <Select {...fieldAria('timezone', problem('timezone'))} {...register('timezone')}>
                {(['near', 'others'] as const).map((group) => (
                  <optgroup key={group} label={t(`timezones.${group}`)}>
                    {zones[group].map((zone) => (
                      <option key={zone} value={zone}>
                        {zone.replaceAll('_', ' ')}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </Select>
            </Row>
            <Row id="currency" label={t('currency')} error={problem('currency')}>
              <Select {...fieldAria('currency', problem('currency'))} {...register('currency')}>
                {[...new Set([saved.currency, ...CURRENCIES])].map((code) => (
                  <option key={code}>{code}</option>
                ))}
              </Select>
            </Row>
            <Row id="distanceUnit" label={t('distanceUnit')}>
              <Select id="distanceUnit" {...register('distanceUnit')}>
                <option value="MILE">{t('miles')}</option>
                <option value="KILOMETER">{t('kilometers')}</option>
              </Select>
            </Row>
            <details className="px-5 py-4">
              <summary className="cursor-pointer font-medium">{t('serviceStates')}</summary>
              <div className="mt-2 grid grid-cols-[repeat(auto-fill,minmax(4.5rem,1fr))]">
                {US_STATES.map((state) => (
                  <Checkbox
                    key={state}
                    label={state}
                    value={state}
                    {...register('serviceStates')}
                  />
                ))}
              </div>
            </details>
          </Card>
          <Card title={t('cards.trips')} text={t('cards.tripsText')}>
            {(
              [
                'pickupWindowMinutes',
                'dwellMinutes',
                'willCallExpiryHours',
                'lateCancelHours',
                'onTimeToleranceMinutes',
                'runDaysAhead',
              ] as const
            ).map(numberRow)}
          </Card>
          <Card title={t('cards.finished')} text={t('cards.finishedText')}>
            <SwitchRow label={t('rule.allowFinishedTripCorrection')}>
              <Switch {...register('allowFinishedTripCorrection')} />
            </SwitchRow>
          </Card>
        </div>
        <div hidden={tab !== 'alerts'} className="flex flex-col gap-5">
          <Card title={t('cards.alerts')} text={t('cards.alertsText')}>
            {TABS.alerts.map(numberRow)}
          </Card>
        </div>
        <div hidden={tab !== 'driver'} className="flex flex-col gap-5">
          <Card title={t('cards.driver')} text={t('cards.driverText')}>
            <SwitchRow label={t('rule.tripOdometer')}>
              <Switch {...register('tripOdometer')} />
            </SwitchRow>
          </Card>
          <Card title={t('cards.speed')} text={t('cards.speedText')}>
            {numberRow('speedLimit')}
          </Card>
        </div>
        <div hidden={tab !== 'billing'} className="flex flex-col gap-5">
          <Card title={t('invoices')} text={t('invoicesText')}>
            {(['billingAddress', 'paymentInstructions'] as const).map((name) => (
              <Row
                key={name}
                id={name}
                label={t(`billing.${name}`)}
                error={problem(name)}
                width="sm:w-96"
              >
                <Textarea {...fieldAria(name, problem(name))} {...register(name)} />
              </Row>
            ))}
            {(['billingPhone', 'billingEmail', 'taxId'] as const).map((name) => (
              <Row key={name} id={name} label={t(`billing.${name}`)} error={problem(name)}>
                <Input {...fieldAria(name, problem(name))} {...register(name)} />
              </Row>
            ))}
          </Card>
        </div>
        <div hidden={tab !== 'security'} className="flex flex-col gap-5">
          <Card title={t('security')} text={t('securityText')}>
            <SwitchRow label={t('twoStepRequired')}>
              <Switch
                {...fieldAria('twoStepRequired', problem('twoStepRequired'))}
                {...register('twoStepRequired')}
              />
            </SwitchRow>
            {problem('twoStepRequired') !== undefined && (
              <p id="twoStepRequired-note" className="text-danger px-5 pb-4">
                {problem('twoStepRequired')}{' '}
                <Link href={`/${company.slug}/account`} className="link">
                  {t('toAccount')}
                </Link>
              </p>
            )}
          </Card>
        </div>
      </fieldset>
      {save.isError && <Notice tone="danger">{errorText(save.error)}</Notice>}
      {mayEdit && (
        <div className="flex items-center justify-end gap-4">
          {save.isSuccess && !formState.isDirty && (
            <span role="status" className="text-accent font-medium">
              {t('saved')}
            </span>
          )}
          <Button
            type="submit"
            variant="primary"
            busy={save.isPending}
            disabled={!formState.isDirty}
          >
            {t('save')}
          </Button>
        </div>
      )}
    </form>
  );
}

function Card({ title, text, children }: { title: string; text: string; children: ReactNode }) {
  return (
    <Panel>
      <header className="border-line border-b px-5 py-4">
        <h2 className="text-base font-semibold">{title}</h2>
        <p className="text-muted mt-0.5 max-w-3xl">{text}</p>
      </header>
      <div className="divide-line divide-y">{children}</div>
    </Panel>
  );
}

interface RowProps {
  readonly id: string;
  readonly label: string;
  readonly hint?: string;
  readonly required?: boolean;
  readonly error?: string | undefined;
  /** Of the control on a large screen. */
  readonly width?: string;
  readonly children: ReactNode;
}

/** The label on the left and the control on the right, like a list of settings. */
function Row({ id, label, hint, required = false, error, width = 'sm:w-72', children }: RowProps) {
  return (
    <div className="flex flex-col gap-2 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
      <div className="min-w-0">
        <label htmlFor={id} className="font-medium">
          {label}
          {required && (
            <span aria-hidden className="text-danger">
              {' *'}
            </span>
          )}
        </label>
        <FieldNote id={id} hint={hint} error={error} />
      </div>
      <div className={classes('shrink-0', width)}>{children}</div>
    </div>
  );
}

function SwitchRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-6 px-5 py-3.5">
      <span className="font-medium">{label}</span>
      {children}
    </label>
  );
}
