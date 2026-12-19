'use client';

import { changeNameSchema, type ChangeNameInput } from '@armoosa/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/button';
import { Field, fieldAria, Input } from '@/components/field';
import { useCompany } from '@/features/auth/session';
import { api } from '@/lib/api-client';
import { useFieldErrorText } from '@/lib/use-error-text';
import { useZodForm } from '@/lib/use-zod-form';
import { StepForm } from './step-form';

const FIELDS = [
  { name: 'firstName', autoComplete: 'given-name' },
  { name: 'lastName', autoComplete: 'family-name' },
] as const;

export function ChangeName() {
  const t = useTranslations('accountPage');
  const { user } = useCompany();
  const [isOpen, setIsOpen] = useState(false);
  if (isOpen) {
    return <ChangeNameForm onClose={() => setIsOpen(false)} />;
  }
  return (
    <div className="flex flex-wrap items-center justify-between gap-4">
      <div className="min-w-0">
        <p className="font-medium break-words">{`${user.firstName} ${user.lastName}`}</p>
        <p className="text-muted break-all">{user.email}</p>
      </div>
      <Button onClick={() => setIsOpen(true)}>{t('changeName')}</Button>
    </div>
  );
}

function ChangeNameForm({ onClose }: { onClose: () => void }) {
  const t = useTranslations('accountPage');
  const fieldNames = useTranslations('fields');
  const fieldError = useFieldErrorText();
  const client = useQueryClient();
  const { user } = useCompany();
  const form = useZodForm<ChangeNameInput, ChangeNameInput>({
    schema: changeNameSchema,
    defaultValues: { firstName: user.firstName, lastName: user.lastName },
  });
  const change = useMutation({
    mutationFn: (input: ChangeNameInput) => api.send('PUT', '/auth/name', input),
    onSuccess: async () => {
      await client.invalidateQueries();
      onClose();
    },
    onError: form.showApiProblems,
  });
  return (
    <StepForm
      text={t('nameText')}
      error={change.error}
      busy={change.isPending}
      submit={t('saveName')}
      onCancel={onClose}
      onSubmit={() => void form.handleSubmit((input) => change.mutate(input))()}
    >
      {FIELDS.map(({ name, autoComplete }, index) => {
        const error = fieldError(form.formState.errors[name]?.message);
        return (
          <Field key={name} id={name} label={fieldNames(name)} error={error}>
            <Input
              autoFocus={index === 0}
              autoComplete={autoComplete}
              maxLength={60}
              {...fieldAria(name, error)}
              {...form.register(name)}
            />
          </Field>
        );
      })}
    </StepForm>
  );
}
