import { useTranslations } from 'next-intl';
import { ApiError } from './api-client';

/** Turns any error into a sentence for the user. */
export function useErrorText(): (error: unknown) => string {
  const t = useTranslations('errors');
  return (error) => {
    const code = error instanceof ApiError ? error.code : 'internal';
    return t.has(code as 'internal') ? t(code as 'internal') : t('internal');
  };
}

/** Turns the problem code of one form field into a sentence. */
export function useFieldErrorText(): (code: string | undefined) => string | undefined {
  const t = useTranslations('fieldErrors');
  return (code) => {
    if (code === undefined) {
      return undefined;
    }
    return t.has(code as 'invalid') ? t(code as 'invalid') : t('invalid');
  };
}
