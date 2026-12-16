'use client';

import {
  forgotPasswordAnswerSchema,
  forgotPasswordSchema,
  type ForgotPasswordInput,
} from '@armoosa/contracts';
import { useMutation } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { Button } from '@/components/button';
import { Notice } from '@/components/feedback';
import { Field, fieldAria, Input } from '@/components/field';
import { api } from '@/lib/api-client';
import { useErrorText, useFieldErrorText } from '@/lib/use-error-text';
import { useZodForm } from '@/lib/use-zod-form';
import { AuthCard } from './auth-card';

/** Asks for a link by email. The answer never shows whether the account exists. */
export function ForgotPassword() {
  const t = useTranslations('forgotPassword');
  const errorText = useErrorText();
  const fieldError = useFieldErrorText();
  const { register, handleSubmit, formState } = useZodForm<
    ForgotPasswordInput,
    ForgotPasswordInput
  >({ schema: forgotPasswordSchema, defaultValues: { email: '' } });
  const ask = useMutation({
    mutationFn: (input: ForgotPasswordInput) =>
      api.submit('POST', '/auth/forgot-password', input, forgotPasswordAnswerSchema),
  });
  const problem = fieldError(formState.errors.email?.message);

  return (
    <AuthCard title={t('title')} text={t('text')}>
      {ask.isSuccess ? (
        <Notice tone={ask.data.delivery === 'sent' ? 'good' : 'warning'}>
          {t(`delivery.${ask.data.delivery}`)}
        </Notice>
      ) : (
        <form
          method="post"
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(event) => void handleSubmit((input) => ask.mutate(input))(event)}
        >
          {ask.isError && <Notice tone="danger">{errorText(ask.error)}</Notice>}
          <Field id="email" label={t('email')} error={problem}>
            <Input
              type="email"
              autoComplete="username"
              autoFocus
              {...fieldAria('email', problem)}
              {...register('email')}
            />
          </Field>
          <Button type="submit" variant="primary" busy={ask.isPending}>
            {t('submit')}
          </Button>
        </form>
      )}
      <Link href="/login" className="text-accent self-start font-medium underline">
        {t('toLogin')}
      </Link>
    </AuthCard>
  );
}
