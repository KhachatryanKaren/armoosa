import { useTranslations } from 'next-intl';
import type { ComponentProps } from 'react';
import { Field, fieldAria, Input } from '@/components/field';

interface CodeFieldProps extends ComponentProps<'input'> {
  readonly hint: string;
  readonly error: string | undefined;
}

/** For a code of the authenticator app or a recovery code, so letters are possible too. */
export function CodeField({ hint, error, ...props }: CodeFieldProps) {
  const t = useTranslations('twoStep');
  return (
    <Field id="code" label={t('code')} hint={hint} error={error}>
      <Input
        autoComplete="one-time-code"
        autoCapitalize="off"
        spellCheck={false}
        className="font-mono tracking-widest"
        {...fieldAria('code', error, hint)}
        {...props}
      />
    </Field>
  );
}
