'use client';

import { loginSchema, type LoginInput } from '@armoosa/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { Button } from '@/components/button';
import { Notice } from '@/components/feedback';
import { Field, fieldAria, Input } from '@/components/field';
import { api } from '@/lib/api-client';
import { useErrorText, useFieldErrorText } from '@/lib/use-error-text';
import { useZodForm } from '@/lib/use-zod-form';
import { AuthCard } from './auth-card';
import { useSession } from './session';

export function LoginForm() {
  const t = useTranslations('login');
  const errorText = useErrorText();
  const fieldError = useFieldErrorText();
  const router = useRouter();
  const client = useQueryClient();
  const { register, handleSubmit, formState } = useZodForm<LoginInput, LoginInput>({
    schema: loginSchema,
    defaultValues: { email: '', password: '' },
  });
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
  });

  const emailError = fieldError(formState.errors.email?.message);
  const passwordError = fieldError(formState.errors.password?.message);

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
