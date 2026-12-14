import { useTranslations } from 'next-intl';

/**
 * Texts of record fields. The names come from shared definitions, so TypeScript cannot check them.
 * A unit test checks that every text exists.
 */
export function useRecordText() {
  const sections = useTranslations('recordSections');
  const fields = useTranslations('fields');
  const hints = useTranslations('fieldHints');
  const choices = useTranslations('choices');
  return {
    section: (name: string) => sections(name as never),
    field: (name: string) => fields(name as never),
    hint: (name: string) => (hints.has(name as never) ? hints(name as never) : undefined),
    choice: (value: string) => choices(value as never),
  };
}
