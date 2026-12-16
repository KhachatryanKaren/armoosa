'use client';

import { loginSchema, type LoginInput } from '@armoosa/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Button } from '@/components/button';
import { Notice } from '@/components/feedback';
import { Field, fieldAria, Input } from '@/components/field';
import { api, ApiError, namesFields } from '@/lib/api-client';
import { useErrorText, useFieldErrorText } from '@/lib/use-error-text';
import { useZodForm } from '@/lib/use-zod-form';
import { AuthCard } from './auth-card';
import { CodeField } from './code-field';
import { useSession } from './session';

export function LoginForm() {
  const t = useTranslations('login');
  const errorText = useErrorText();
  const fieldError = useFieldErrorText();
  const router = useRouter();
  const client = useQueryClient();
  const twoStep = useTranslations('twoStep');
  /** The password is correct, and this person uses two-step login. */
  const [asksCode, setAsksCode] = useState(false);
  const { register, handleSubmit, formState, showApiProblems } = useZodForm<LoginInput, LoginInput>(
    {
      schema: loginSchema,
      defaultValues: { email: '', password: '', code: '' },
      prepare: (values) => ({ ...values, code: asksCode ? values.code : undefined }),
    },
  );
  // The front page leads everybody here, also people who are signed in already.
  const signedIn = useSession().data !== undefined;
  useEffect(() => {
    if (signedIn) {
      router.replace('/companies');
    }
  }, [signedIn, router]);

  const login = useMutation({
    mutationFn: (input: LoginInput) => api.send('POST', '/auth/login', input),
    onSuccess: () => {
      client.clear();
      router.replace('/companies');
    },
    onError: (error) => {
      if (error instanceof ApiError && error.code === 'code_needed') {
        setAsksCode(true);
        login.reset();
      } else {
        showApiProblems(error);
      }
    },
  });

  const emailError = fieldError(formState.errors.email?.message);
  const passwordError = fieldError(formState.errors.password?.message);

  if (asksCode) {
    return (
      <AuthCard title={twoStep('loginTitle')} text={twoStep('loginText')}>
        <form
          method="post"
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(event) => void handleSubmit((input) => login.mutate(input))(event)}
        >
          {login.isError && !namesFields(login.error) && (
            <Notice tone="danger">{errorText(login.error)}</Notice>
          )}
          <CodeField
            autoFocus
            hint={twoStep('codeHint')}
            error={fieldError(formState.errors.code?.message)}
            {...register('code')}
          />
          <Button type="submit" variant="primary" busy={login.isPending || login.isSuccess}>
            {t('submit')}
          </Button>
          <Button
            variant="quiet"
            onClick={() => {
              login.reset();
              setAsksCode(false);
            }}
          >
            {twoStep('back')}
          </Button>
        </form>
      </AuthCard>
    );
  }
  return (
    <AuthCard title={t('title')} text={t('text')}>
      <form
        // Before React is ready the browser sends the form itself. GET would show the password.
        method="post"
        noValidate
        className="flex flex-col gap-4"
        onSubmit={(event) => void handleSubmit((input) => login.mutate(input))(event)}
      >
        {login.isError && <Notice tone="danger">{errorText(login.error)}</Notice>}
        <Field id="email" label={t('email')} error={emailError}>
          <Input
            type="email"
            autoComplete="username"
            autoFocus
            {...fieldAria('email', emailError)}
            {...register('email')}
          />
        </Field>
        <Field id="password" label={t('password')} error={passwordError}>
          <Input
            type="password"
            autoComplete="current-password"
            {...fieldAria('password', passwordError)}
            {...register('password')}
          />
        </Field>
        <Link
          href="/forgot-password"
          className="text-accent -mt-2 self-start font-medium underline"
        >
          {t('forgotPassword')}
        </Link>
        <Button type="submit" variant="primary" busy={login.isPending || login.isSuccess}>
          {t('submit')}
        </Button>
      </form>
      <p className="text-muted">
        {t('newCompany')}{' '}
        <Link href="/register" className="text-accent font-medium underline">
          {t('toRegister')}
        </Link>
      </p>
    </AuthCard>
  );
}
