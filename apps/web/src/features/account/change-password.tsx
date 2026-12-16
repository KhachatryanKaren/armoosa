'use client';

import { changePasswordSchema, type ChangePasswordInput } from '@armoosa/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/button';
import { Notice } from '@/components/feedback';
import { Field, fieldAria, Input } from '@/components/field';
import { CodeField } from '@/features/auth/code-field';
import { useCompany } from '@/features/auth/session';
import { api } from '@/lib/api-client';
import { useFieldErrorText } from '@/lib/use-error-text';
import { useZodForm } from '@/lib/use-zod-form';
import { DEVICES_URL } from './device-list';
import { PasswordField } from './password-field';
import { StepForm } from './step-form';

export function ChangePassword() {
  const t = useTranslations('accountPage');
  const [state, setState] = useState<'closed' | 'open' | 'changed'>('closed');
  if (state === 'open') {
    return (
      <ChangePasswordForm
        onCancel={() => setState('closed')}
        onChanged={() => setState('changed')}
      />
    );
  }
  return (
    <div className="flex flex-col items-start gap-4">
      {state === 'changed' && <Notice tone="good">{t('passwordChanged')}</Notice>}
      <Button onClick={() => setState('open')}>{t('changePassword')}</Button>
    </div>
  );
}

interface ChangePasswordFormProps {
  readonly onCancel: () => void;
  readonly onChanged: () => void;
}

function ChangePasswordForm({ onCancel, onChanged }: ChangePasswordFormProps) {
  const t = useTranslations('accountPage');
  const twoStep = useTranslations('twoStep');
  const fieldError = useFieldErrorText();
  const client = useQueryClient();
  const { user } = useCompany();
  const form = useZodForm<ChangePasswordInput, ChangePasswordInput>({
    schema: changePasswordSchema,
    defaultValues: { password: '', newPassword: '', code: '' },
    prepare: (values) => ({ ...values, code: user.twoStep ? values.code : undefined }),
  });
  const change = useMutation({
    mutationFn: (input: ChangePasswordInput) => api.send('POST', '/auth/password', input),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: [DEVICES_URL] });
      onChanged();
    },
    onError: form.showApiProblems,
  });
  const { errors } = form.formState;
  const newError = fieldError(errors.newPassword?.message);
  return (
    <StepForm
      text={t('passwordText')}
      error={change.error}
      busy={change.isPending}
      submit={t('changePassword')}
      onCancel={onCancel}
      onSubmit={() => void form.handleSubmit((input) => change.mutate(input))()}
    >
      {/* Tells password managers which login this password belongs to. */}
      <input type="hidden" name="username" autoComplete="username" value={user.email} readOnly />
      <PasswordField
        autoFocus
        error={fieldError(errors.password?.message)}
        {...form.register('password')}
      />
      <Field id="newPassword" label={t('newPassword')} hint={t('newPasswordHint')} error={newError}>
        <Input
          type="password"
          autoComplete="new-password"
          {...fieldAria('newPassword', newError, t('newPasswordHint'))}
          {...form.register('newPassword')}
        />
      </Field>
      {user.twoStep && (
        <CodeField
          hint={twoStep('codeHint')}
          error={fieldError(errors.code?.message)}
          {...form.register('code')}
        />
      )}
    </StepForm>
  );
}
