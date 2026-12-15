'use client';

import { registerSchema, type RegisterInput } from '@armoosa/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/button';
import { Notice } from '@/components/feedback';
import { Field, fieldAria, Input } from '@/components/field';
import { api } from '@/lib/api-client';
import { useErrorText, useFieldErrorText } from '@/lib/use-error-text';
import { useZodForm } from '@/lib/use-zod-form';
import { AuthCard } from './auth-card';

type Values = Omit<RegisterInput, 'timezone'>;

const FIELDS = [
  { name: 'companyName', type: 'text', autoComplete: 'organization' },
  { name: 'firstName', type: 'text', autoComplete: 'given-name' },
  { name: 'lastName', type: 'text', autoComplete: 'family-name' },
  { name: 'email', type: 'email', autoComplete: 'username' },
  { name: 'password', type: 'password', autoComplete: 'new-password' },
] as const;

/** Creates a company together with the login of its owner. */
export function RegisterForm() {
  const t = useTranslations('register');
  const errorText = useErrorText();
  const fieldError = useFieldErrorText();
  const router = useRouter();
  const client = useQueryClient();
  const { register, handleSubmit, formState, showApiProblems } = useZodForm<Values, RegisterInput>({
    schema: registerSchema,
    defaultValues: { companyName: '', firstName: '', lastName: '', email: '', password: '' },
    // The owner can change the timezone later in the settings.
    prepare: (values) => ({
      ...values,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    }),
  });
  const create = useMutation({
    mutationFn: (input: RegisterInput) => api.send('POST', '/auth/register', input),
    onSuccess: () => {
      client.clear();
      router.replace('/companies');
    },
    onError: showApiProblems,
  });
  const hasFieldErrors = Object.keys(formState.errors).length > 0;

  return (
    <AuthCard title={t('title')} text={t('text')}>
      <form
        // Before React is ready the browser sends the form itself. GET would show the password.
        method="post"
        noValidate
        className="flex flex-col gap-4"
        onSubmit={(event) => void handleSubmit((input) => create.mutate(input))(event)}
      >
        {create.isError && !hasFieldErrors && (
          <Notice tone="danger">{errorText(create.error)}</Notice>
        )}
        {FIELDS.map(({ name, type, autoComplete }) => {
          const problem = fieldError(formState.errors[name]?.message);
          const hint = name === 'password' ? t('passwordHint') : undefined;
          return (
            <Field key={name} id={name} label={t(name)} hint={hint} error={problem}>
              <Input
                type={type}
                autoComplete={autoComplete}
                autoFocus={name === 'companyName'}
                {...fieldAria(name, problem, hint)}
                {...register(name)}
              />
            </Field>
          );
        })}
        <Button type="submit" variant="primary" busy={create.isPending || create.isSuccess}>
          {t('submit')}
        </Button>
      </form>
      <p className="text-muted">
        {t('haveAccount')}{' '}
        <Link href="/login" className="text-accent font-medium underline">
          {t('toLogin')}
        </Link>
      </p>
    </AuthCard>
  );
}
