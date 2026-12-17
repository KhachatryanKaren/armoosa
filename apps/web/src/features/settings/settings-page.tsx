'use client';

import { companySettingsSchema, type CompanySettings } from '@armoosa/contracts';
import { US_STATES } from '@armoosa/domain';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { Button } from '@/components/button';
import { EmptyState, Notice, Skeleton } from '@/components/feedback';
import { Checkbox, Field, fieldAria, Input, Select, Textarea } from '@/components/field';
import { Page, Panel } from '@/components/layout';
import { useCompany } from '@/features/auth/session';
import { api } from '@/lib/api-client';
import { useErrorText, useFieldErrorText } from '@/lib/use-error-text';
import { useZodForm } from '@/lib/use-zod-form';
import { timezones } from './timezones';

const CURRENCIES = ['USD', 'CAD', 'EUR', 'GBP', 'AMD'];
const RULES = [
  'pickupWindowMinutes',
  'dwellMinutes',
  'willCallExpiryHours',
  'lateCancelHours',
  'onTimeToleranceMinutes',
  'noShowWaitMinutes',
  'pickupSoonMinutes',
  'appointmentRiskMinutes',
  'speedLimit',
  'runDaysAhead',
] as const;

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
  const problem = (name: keyof CompanySettings) => fieldError(formState.errors[name]?.message);

  return (
    <form
      noValidate
      className="flex flex-col gap-5"
      onSubmit={(event) => void handleSubmit((input) => save.mutate(input))(event)}
    >
      <fieldset disabled={!mayEdit} className="contents">
        <Panel className="p-5">
          <h2 className="mb-4 font-semibold">{t('company')}</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="name" label={t('name')} required error={problem('name')}>
              <Input {...fieldAria('name', problem('name'))} {...register('name')} />
            </Field>
            <Field id="timezone" label={t('timezone')} error={problem('timezone')}>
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
            </Field>
            <Field id="currency" label={t('currency')} error={problem('currency')}>
              <Select {...fieldAria('currency', problem('currency'))} {...register('currency')}>
                {[...new Set([saved.currency, ...CURRENCIES])].map((code) => (
                  <option key={code}>{code}</option>
                ))}
              </Select>
            </Field>
            <Field id="distanceUnit" label={t('distanceUnit')}>
              <Select id="distanceUnit" {...register('distanceUnit')}>
                <option value="MILE">{t('miles')}</option>
                <option value="KILOMETER">{t('kilometers')}</option>
              </Select>
            </Field>
          </div>
          <details className="mt-5">
            <summary className="font-medium">{t('serviceStates')}</summary>
            <div className="mt-2 grid grid-cols-[repeat(auto-fill,minmax(4.5rem,1fr))]">
              {US_STATES.map((state) => (
                <Checkbox key={state} label={state} value={state} {...register('serviceStates')} />
              ))}
            </div>
          </details>
        </Panel>
        <Panel className="p-5">
          <h2 className="font-semibold">{t('invoices')}</h2>
          <p className="text-muted mt-1 mb-4">{t('invoicesText')}</p>
          <div className="grid gap-4 sm:grid-cols-2">
            {(['billingAddress', 'paymentInstructions'] as const).map((name) => (
              <Field key={name} id={name} label={t(`billing.${name}`)} error={problem(name)}>
                <Textarea {...fieldAria(name, problem(name))} {...register(name)} />
              </Field>
            ))}
            {(['billingPhone', 'billingEmail', 'taxId'] as const).map((name) => (
              <Field key={name} id={name} label={t(`billing.${name}`)} error={problem(name)}>
                <Input {...fieldAria(name, problem(name))} {...register(name)} />
              </Field>
            ))}
          </div>
        </Panel>
        <Panel className="p-5">
          <h2 className="font-semibold">{t('rules')}</h2>
          <p className="text-muted mt-1 mb-4">{t('rulesText')}</p>
          <div className="grid gap-4 sm:grid-cols-2">
            {RULES.map((name) => (
              <Field
                key={name}
                id={name}
                label={t(`rule.${name}`)}
                hint={t(`ruleHint.${name}`)}
                error={problem(name)}
              >
                <Input
                  type="number"
                  className="tabular-nums"
                  {...fieldAria(name, problem(name), t(`ruleHint.${name}`))}
                  {...register(name, { valueAsNumber: true })}
                />
              </Field>
            ))}
          </div>
          <Checkbox
            className="mt-3"
            label={t('rule.allowFinishedTripCorrection')}
            {...register('allowFinishedTripCorrection')}
          />
          <Checkbox label={t('rule.tripOdometer')} {...register('tripOdometer')} />
        </Panel>
        <Panel className="p-5">
          <h2 className="font-semibold">{t('security')}</h2>
          <p className="text-muted mt-1 mb-2 max-w-prose">{t('securityText')}</p>
          <Checkbox
            label={t('twoStepRequired')}
            {...fieldAria('twoStepRequired', problem('twoStepRequired'))}
            {...register('twoStepRequired')}
          />
          {problem('twoStepRequired') !== undefined && (
            <p id="twoStepRequired-note" className="text-danger">
              {problem('twoStepRequired')}{' '}
              <Link href={`/${company.slug}/account`} className="link">
                {t('toAccount')}
              </Link>
            </p>
          )}
        </Panel>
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
