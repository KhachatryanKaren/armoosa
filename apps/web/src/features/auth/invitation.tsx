'use client';

import {
  acceptInvitationSchema,
  invitationPreviewSchema,
  type AcceptInvitationInput,
  type InvitationPreview,
} from '@armoosa/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useSyncExternalStore } from 'react';
import { Button } from '@/components/button';
import { Notice, Skeleton } from '@/components/feedback';
import { Field, fieldAria, Input } from '@/components/field';
import { api, ApiError, namesFields } from '@/lib/api-client';
import { useErrorText, useFieldErrorText } from '@/lib/use-error-text';
import { useZodForm } from '@/lib/use-zod-form';
import { AuthCard } from './auth-card';
import { CodeField } from './code-field';

function subscribeToHash(listener: () => void): () => void {
  window.addEventListener('hashchange', listener);
  return () => window.removeEventListener('hashchange', listener);
}

/** The secret is behind `#`, so browsers never send it to a server or write it to server logs. */
const useToken = () =>
  useSyncExternalStore(
    subscribeToHash,
    () => window.location.hash.slice(1),
    () => null,
  );

export function Invitation() {
  const t = useTranslations('invitation');
  const errorText = useErrorText();
  const token = useToken();
  const preview = useQuery({
    queryKey: ['invitation', token],
    enabled: token !== null,
    queryFn: () =>
      api.submit('POST', '/auth/invitations/preview', { token }, invitationPreviewSchema),
  });

  if (preview.isError) {
    return (
      <AuthCard title={t('invalidTitle')} text={errorText(preview.error)}>
        <Link href="/login" className="text-accent font-medium underline">
          {t('toLogin')}
        </Link>
      </AuthCard>
    );
  }
  if (token === null || preview.data === undefined) {
    return <Skeleton rows={4} />;
  }
  return <InvitationForm token={token} preview={preview.data} />;
}

interface InvitationFormProps {
  readonly token: string;
  readonly preview: InvitationPreview;
}

type Values = Record<'firstName' | 'lastName' | 'password' | 'code', string>;

function InvitationForm({ token, preview }: InvitationFormProps) {
  const t = useTranslations('invitation');
  const errorText = useErrorText();
  const fieldError = useFieldErrorText();
  const router = useRouter();
  const client = useQueryClient();
  const { hasAccount, companyName, email } = preview;

  const twoStep = useTranslations('twoStep');
  const [asksCode, setAsksCode] = useState(false);
  const { register, handleSubmit, formState, showApiProblems } = useZodForm<
    Values,
    AcceptInvitationInput
  >({
    schema: acceptInvitationSchema,
    defaultValues: {
      firstName: preview.firstName,
      lastName: preview.lastName,
      password: '',
      code: '',
    },
    prepare: ({ code, ...values }) => ({
      ...values,
      token,
      hasAccount,
      ...(asksCode && { code }),
    }),
  });
  const accept = useMutation({
    mutationFn: (input: AcceptInvitationInput) =>
      api.send('POST', '/auth/invitations/accept', input),
    onSuccess: () => {
      client.clear();
      router.replace('/companies');
    },
    onError: (error) => {
      if (error instanceof ApiError && error.code === 'code_needed') {
        setAsksCode(true);
        accept.reset();
      } else {
        showApiProblems(error);
      }
    },
  });

  const problem = (name: keyof Values) =>
    fieldError((formState.errors as Partial<Record<string, { message?: string }>>)[name]?.message);
  const passwordHint = hasAccount ? t('existingPasswordHint') : t('newPasswordHint');

  return (
    <AuthCard title={t('title', { company: companyName })} text={t('text', { email })}>
      <form
        // Before React is ready the browser sends the form itself. GET would show the password.
        method="post"
        noValidate
        className="flex flex-col gap-4"
        onSubmit={(event) => void handleSubmit((input) => accept.mutate(input))(event)}
      >
        {accept.isError && !namesFields(accept.error) && (
          <Notice tone="danger">{errorText(accept.error)}</Notice>
        )}
        {/* Tells password managers which login this password belongs to. */}
        <input type="hidden" name="username" autoComplete="username" value={email} readOnly />
        {!hasAccount &&
          (['firstName', 'lastName'] as const).map((name) => (
            <Field key={name} id={name} label={t(name)} error={problem(name)}>
              <Input
                autoComplete={name === 'firstName' ? 'given-name' : 'family-name'}
                {...fieldAria(name, problem(name))}
                {...register(name)}
              />
            </Field>
          ))}
        <Field id="password" label={t('password')} hint={passwordHint} error={problem('password')}>
          <Input
            type="password"
            autoComplete={hasAccount ? 'current-password' : 'new-password'}
            {...fieldAria('password', problem('password'), passwordHint)}
            {...register('password')}
          />
        </Field>
        {asksCode && (
          <CodeField
            autoFocus
            hint={twoStep('codeHint')}
            error={problem('code')}
            {...register('code')}
          />
        )}
        <Button type="submit" variant="primary" busy={accept.isPending || accept.isSuccess}>
          {t('submit')}
        </Button>
      </form>
    </AuthCard>
  );
}
