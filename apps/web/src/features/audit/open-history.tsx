'use client';

import { openHistorySchema, type OpenHistoryInput } from '@armoosa/contracts';
import { useMutation } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { Panel } from '@/components/layout';
import { PasswordField } from '@/features/account/password-field';
import { StepForm } from '@/features/account/step-form';
import { CodeField } from '@/features/auth/code-field';
import { useCompany } from '@/features/auth/session';
import { api } from '@/lib/api-client';
import { useFieldErrorText } from '@/lib/use-error-text';
import { useZodForm } from '@/lib/use-zod-form';

/** Asks for the password again, so nobody reads the history on a computer left open. */
export function OpenHistory({ onOpened }: { onOpened: () => Promise<void> }) {
  const t = useTranslations('audit');
  const twoStep = useTranslations('twoStep');
  const fieldError = useFieldErrorText();
  const { path, user } = useCompany();
  const form = useZodForm<OpenHistoryInput, OpenHistoryInput>({
    schema: openHistorySchema,
    defaultValues: { password: '', code: '' },
    prepare: (values) => ({ ...values, code: user.twoStep ? values.code : undefined }),
  });
  const open = useMutation({
    mutationFn: (input: OpenHistoryInput) => api.send('POST', path('audit/open'), input),
    onSuccess: onOpened,
    onError: form.showApiProblems,
  });
  const { errors } = form.formState;
  return (
    <Panel className="p-5">
      <StepForm
        text={t('openText')}
        error={open.error}
        busy={open.isPending}
        submit={t('open')}
        onSubmit={() => void form.handleSubmit((input) => open.mutate(input))()}
      >
        {/* Tells password managers which login this password belongs to. */}
        <input type="hidden" name="username" autoComplete="username" value={user.email} readOnly />
        <PasswordField
          autoFocus
          error={fieldError(errors.password?.message)}
          {...form.register('password')}
        />
        {user.twoStep && (
          <CodeField
            hint={twoStep('codeHint')}
            error={fieldError(errors.code?.message)}
            {...form.register('code')}
          />
        )}
      </StepForm>
    </Panel>
  );
}
