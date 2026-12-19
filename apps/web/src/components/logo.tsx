import { useTranslations } from 'next-intl';
import { RouteMark } from './route-mark';

/** The sign and the name. Put it inside a link. */
export function Logo() {
  const t = useTranslations('app');
  return (
    <span className="flex items-center gap-2">
      <span className="bg-accent text-accent-ink grid size-7 place-items-center rounded-md">
        <RouteMark className="size-4.5" />
      </span>
      <span className="text-accent text-base font-bold tracking-[0.14em] uppercase">
        {t('name')}
      </span>
    </span>
  );
}
