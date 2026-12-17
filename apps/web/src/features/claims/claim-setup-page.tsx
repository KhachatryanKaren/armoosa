'use client';

import { claimSetupSchema, type ClaimSetupInput } from '@armoosa/contracts';
import { CLAIM_ID_TYPES, missingForClaims } from '@armoosa/domain';
import { ArrowLeft } from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { Button } from '@/components/button';
import { EmptyState, Notice, Skeleton } from '@/components/feedback';
import { Checkbox, Field, fieldAria, Input, Select } from '@/components/field';
import { Page, Panel } from '@/components/layout';
import { useCompany } from '@/features/auth/session';
import { useErrorText, useFieldErrorText } from '@/lib/use-error-text';
import { useZodForm } from '@/lib/use-zod-form';
import { useClaimSetup, useSaveClaimSetup } from './queries';

const COMPANY = [
  'name',
  'npi',
  'taxId',
  'taxonomy',
  'street',
  'unit',
  'city',
  'state',
  'zip',
] as const;
const CONTACT = ['contactName', 'phone', 'email'] as const;
type TextName =
  (typeof COMPANY | typeof CONTACT)[number] | 'submitterId' | 'receiverId' | 'receiverName';

const HINTED = ['taxonomy', 'street', 'zip', 'contactName'] as const;
const isHinted = (name: string): name is (typeof HINTED)[number] =>
  HINTED.some((hinted) => hinted === name);

export function ClaimSetupPage() {
  const t = useTranslations('claims');
  const records = useTranslations('records');
  const errorText = useErrorText();
  const { can, company } = useCompany();
  const setup = useClaimSetup();

  if (!can('claims:view')) {
    return <EmptyState title={records('noAccessTitle')} text={records('noAccessText')} />;
  }
  return (
    <Page
      title={t('setupPage.title')}
      text={t('setupPage.text')}
      actions={
        <Link
          href={`/${company.slug}/claims`}
          className="text-muted hover:text-ink flex items-center gap-1.5 font-medium"
        >
          <ArrowLeft aria-hidden className="size-4" />
          {t('title')}
        </Link>
      }
    >
      {setup.isError && <Notice tone="danger">{errorText(setup.error)}</Notice>}
      {setup.isPending && <Skeleton rows={10} />}
      {setup.data !== undefined && <SetupForm saved={setup.data} />}
    </Page>
  );
}

function SetupForm({ saved }: { saved: ClaimSetupInput }) {
  const t = useTranslations('claims.setupPage');
  const errorText = useErrorText();
  const fieldError = useFieldErrorText();
  const mayEdit = useCompany().can('claims:edit');
  const save = useSaveClaimSetup();
  const { register, handleSubmit, formState, reset, showApiProblems } = useZodForm<
    ClaimSetupInput,
    ClaimSetupInput
  >({ schema: claimSetupSchema, defaultValues: saved });
  const missing = missingForClaims(saved);

  const text = (name: TextName) => {
    const error = fieldError(formState.errors[name]?.message);
    const hint = isHinted(name) ? t(`hints.${name}`) : undefined;
    return (
      <Field
        key={name}
        id={name}
        label={t(`fields.${name}`)}
        required={name !== 'unit' && name !== 'email'}
        hint={hint}
        error={error}
      >
        <Input autoComplete="off" {...fieldAria(name, error, hint)} {...register(name)} />
      </Field>
    );
  };
  const idType = (name: 'submitterIdType' | 'receiverIdType') => (
    <Field id={name} label={t(`fields.${name}`)}>
      <Select id={name} {...register(name)}>
        {CLAIM_ID_TYPES.map((type) => (
          <option key={type} value={type}>
            {t(`idTypes.${type}`)}
          </option>
        ))}
      </Select>
    </Field>
  );

  return (
    <form
      noValidate
      className="flex flex-col gap-5"
      onSubmit={(event) =>
        void handleSubmit((input) =>
          save.mutate(input, { onSuccess: (result) => reset(result), onError: showApiProblems }),
        )(event)
      }
    >
      {missing.length === 0 ? (
        <Notice tone="good">{t('complete')}</Notice>
      ) : (
        <Notice tone="warning">
          {t('missing')} {missing.map((name) => t(`fields.${name}`)).join(', ')}.
        </Notice>
      )}
      <fieldset disabled={!mayEdit} className="contents">
        <Panel className="p-5">
          <h2 className="font-semibold">{t('company')}</h2>
          <p className="text-muted mt-1 mb-4">{t('companyText')}</p>
          <div className="grid gap-4 sm:grid-cols-2">{COMPANY.map(text)}</div>
          <div className="mt-4 grid gap-4 sm:grid-cols-3">{CONTACT.map(text)}</div>
        </Panel>
        <Panel className="p-5">
          <h2 className="font-semibold">{t('connection')}</h2>
          <p className="text-muted mt-1 mb-4">{t('connectionText')}</p>
          <div className="grid gap-4 sm:grid-cols-2">
            {text('submitterId')}
            {idType('submitterIdType')}
            {text('receiverId')}
            {idType('receiverIdType')}
            {text('receiverName')}
          </div>
        </Panel>
        <Panel className="p-5">
          <h2 className="mb-2 font-semibold">{t('mode')}</h2>
          <Checkbox label={t('signaturesOnFile')} {...register('signaturesOnFile')} />
          <Checkbox label={t('isTest')} aria-describedby="isTest-note" {...register('isTest')} />
          <p id="isTest-note" className="text-muted text-xs">
            {t('isTestHint')}
          </p>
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
          <Button type="submit" variant="primary" busy={save.isPending}>
            {t('save')}
          </Button>
        </div>
      )}
    </form>
  );
}
