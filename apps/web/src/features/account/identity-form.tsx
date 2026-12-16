import { identitySchema, type IdentityInput } from '@armoosa/contracts';
import { useMutation } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { CodeField } from '@/features/auth/code-field';
import { useCompany } from '@/features/auth/session';
import { api } from '@/lib/api-client';
import { useFieldErrorText } from '@/lib/use-error-text';
import { useZodForm } from '@/lib/use-zod-form';
import { PasswordField } from './password-field';
import { StepForm } from './step-form';

interface IdentityFormProps {
  /** Gets the password, and the code of a person who uses two-step login. */
  readonly url: string;
  readonly text: string;
  readonly submit: string;
  readonly danger?: boolean;
  readonly onCancel?: () => void;
  readonly onDone: () => Promise<void>;
}

/** Asks a signed-in person who they are, so a computer left open is not enough. */
export function IdentityForm({ url, onDone, ...texts }: IdentityFormProps) {
  const twoStep = useTranslations('twoStep');
  const fieldError = useFieldErrorText();
  const { user } = useCompany();
  const form = useZodForm<IdentityInput, IdentityInput>({
    schema: identitySchema,
    defaultValues: { password: '', code: '' },
    prepare: (values) => ({ ...values, code: user.twoStep ? values.code : undefined }),
  });
  const send = useMutation({
    mutationFn: (input: IdentityInput) => api.send('POST', url, input),
    onSuccess: onDone,
    onError: form.showApiProblems,
  });
  const { errors } = form.formState;
  return (
    <StepForm
      {...texts}
      error={send.error}
      busy={send.isPending}
      onSubmit={() => void form.handleSubmit((input) => send.mutate(input))()}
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
  );
}
