'use client';

import { resetPasswordSchema, type ResetPasswordInput } from '@armoosa/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useState } from 'react';
import { Button } from '@/components/button';
import { Notice, Skeleton } from '@/components/feedback';
import { Field, fieldAria, Input } from '@/components/field';
import { api, ApiError, namesFields } from '@/lib/api-client';
import { useErrorText, useFieldErrorText } from '@/lib/use-error-text';
import { useZodForm } from '@/lib/use-zod-form';
import { AuthCard } from './auth-card';
import { CodeField } from './code-field';
import { useLinkToken } from './use-link-token';

type Values = Record<'newPassword' | 'code', string>;

/** Opened from the email. After saving, the person signs in with the new password. */
export function ResetPassword() {
  const t = useTranslations('resetPassword');
  const twoStep = useTranslations('twoStep');
  const errorText = useErrorText();
  const fieldError = useFieldErrorText();
  const client = useQueryClient();
  const token = useLinkToken();
  const [asksCode, setAsksCode] = useState(false);
  const { register, handleSubmit, formState, showApiProblems } = useZodForm<
    Values,
    ResetPasswordInput
  >({
    schema: resetPasswordSchema,
    defaultValues: { newPassword: '', code: '' },
    prepare: ({ newPassword, code }) => ({ token, newPassword, ...(asksCode && { code }) }),
  });
  const save = useMutation({
    mutationFn: (input: ResetPasswordInput) => api.send('POST', '/auth/reset-password', input),
    // Every device is signed out, also this one.
    onSuccess: () => client.clear(),
    onError: (error) => {
      if (error instanceof ApiError && error.code === 'code_needed') {
        setAsksCode(true);
        save.reset();
      } else {
        showApiProblems(error);
      }
    },
  });

  if (token === null) {
    return <Skeleton rows={4} />;
  }
  const isInvalid =
    token.length < 20 || (save.error instanceof ApiError && save.error.code === 'invalid_reset');
  if (isInvalid) {
    return (
      <AuthCard title={t('invalidTitle')} text={t('invalidText')}>
        <Link href="/forgot-password" className="text-accent font-medium underline">
          {t('again')}
        </Link>
      </AuthCard>
    );
  }
  if (save.isSuccess) {
    return (
      <AuthCard title={t('doneTitle')} text={t('doneText')}>
        <Link href="/login" className="text-accent font-medium underline">
          {t('toLogin')}
        </Link>
      </AuthCard>
    );
  }
  const problem = fieldError(formState.errors.newPassword?.message);
  return (
    <AuthCard title={t('title')} text={t('text')}>
      <form
        // Before React is ready the browser sends the form itself. GET would show the password.
        method="post"
        noValidate
        className="flex flex-col gap-4"
        onSubmit={(event) => void handleSubmit((input) => save.mutate(input))(event)}
      >
        {save.isError && !namesFields(save.error) && (
          <Notice tone="danger">{errorText(save.error)}</Notice>
        )}
        <Field id="newPassword" label={t('newPassword')} hint={t('hint')} error={problem}>
          <Input
            type="password"
            autoComplete="new-password"
            autoFocus
            {...fieldAria('newPassword', problem, t('hint'))}
            {...register('newPassword')}
          />
        </Field>
        {asksCode && (
          <CodeField
            autoFocus
            hint={twoStep('codeHint')}
            error={fieldError(formState.errors.code?.message)}
            {...register('code')}
          />
        )}
        <Button type="submit" variant="primary" busy={save.isPending}>
          {t('submit')}
        </Button>
      </form>
    </AuthCard>
  );
}
