import { useTranslations } from 'next-intl';
import type { ComponentProps } from 'react';
import { Field, fieldAria, Input } from '@/components/field';

interface PasswordFieldProps extends ComponentProps<'input'> {
  readonly error: string | undefined;
}

/** Asks a signed-in person for their password again. */
export function PasswordField({ error, ...props }: PasswordFieldProps) {
  const t = useTranslations('twoStep');
  return (
    <Field id="password" label={t('password')} error={error}>
      <Input
        type="password"
        autoComplete="current-password"
        {...fieldAria('password', error)}
        {...props}
      />
    </Field>
  );
}
