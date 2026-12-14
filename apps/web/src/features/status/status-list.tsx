import { useTranslations } from 'next-intl';
import type { SystemStatus } from './get-system-status';

interface StatusListProps {
  readonly title: string;
  /** `undefined` while the check is still running. */
  readonly status: SystemStatus | undefined;
}

export function StatusList({ title, status }: StatusListProps) {
  const t = useTranslations('start');
  const label = (up: boolean | undefined) =>
    up === undefined ? t('checking') : up ? t('up') : t('down');

  return (
    <section className="rounded-lg border border-slate-200 p-4 dark:border-slate-800">
      <h2 className="mb-2 text-sm text-slate-600 dark:text-slate-400">{title}</h2>
      <p>
        {t('api')}: <strong>{label(status?.api)}</strong>
      </p>
      <p>
        {t('database')}: <strong>{label(status?.database)}</strong>
      </p>
    </section>
  );
}
