import { useTranslations } from 'next-intl';
import { useMyOpenAlerts } from './queries';

/** How many alerts wait for this person. */
export function AlertCount() {
  const t = useTranslations('alerts');
  const { length } = useMyOpenAlerts();
  return (
    length > 0 && (
      <span className="bg-danger-soft text-danger ml-auto rounded-full px-2 text-xs leading-5 font-semibold tabular-nums">
        {length}
        <span className="sr-only">{` ${t('waiting')}`}</span>
      </span>
    )
  );
}
