'use client';

import { jobTitleSchema, type JobTitleInput } from '@armoosa/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import type { z } from 'zod';
import { Button } from '@/components/button';
import { Field, fieldAria, Input } from '@/components/field';
import { useCompany } from '@/features/auth/session';
import { api } from '@/lib/api-client';
import { useFieldErrorText } from '@/lib/use-error-text';
import { useZodForm } from '@/lib/use-zod-form';
import { StepForm } from './step-form';

/** Unlike the name, it belongs to one company. */
export function JobTitle() {
  const t = useTranslations('accountPage');
  const { company } = useCompany();
  const [isOpen, setIsOpen] = useState(false);
  if (isOpen) {
    return <JobTitleForm onClose={() => setIsOpen(false)} />;
  }
  return (
    <div className="flex flex-wrap items-center justify-between gap-4">
      <p className={company.jobTitle === null ? 'text-muted' : 'font-medium break-words'}>
        {company.jobTitle ?? t('noJobTitle')}
      </p>
      <Button onClick={() => setIsOpen(true)}>{t('changeJobTitle')}</Button>
    </div>
  );
}

function JobTitleForm({ onClose }: { onClose: () => void }) {
  const t = useTranslations('accountPage');
  const fieldNames = useTranslations('fields');
  const fieldError = useFieldErrorText();
  const client = useQueryClient();
  const { company, path } = useCompany();
  const form = useZodForm<z.input<typeof jobTitleSchema>, JobTitleInput>({
    schema: jobTitleSchema,
    defaultValues: { jobTitle: company.jobTitle ?? '' },
  });
  const change = useMutation({
    mutationFn: (input: JobTitleInput) => api.send('PUT', path('team/own/job-title'), input),
    onSuccess: async () => {
      await client.invalidateQueries();
      onClose();
    },
    onError: form.showApiProblems,
  });
  const error = fieldError(form.formState.errors.jobTitle?.message);
  return (
    <StepForm
      text={t('jobTitleText', { company: company.name })}
      error={change.error}
      busy={change.isPending}
      submit={t('saveJobTitle')}
      onCancel={onClose}
      onSubmit={() => void form.handleSubmit((input) => change.mutate(input))()}
    >
      <Field id="jobTitle" label={fieldNames('jobTitle')} error={error}>
        <Input
          autoFocus
          autoComplete="organization-title"
          maxLength={60}
          {...fieldAria('jobTitle', error)}
          {...form.register('jobTitle')}
        />
      </Field>
    </StepForm>
  );
}
