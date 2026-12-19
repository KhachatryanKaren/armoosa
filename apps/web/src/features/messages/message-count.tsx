import { useTranslations } from 'next-intl';
import { useUnread } from './queries';

/** How many messages wait for an answer or a reader. */
export function MessageCount() {
  const t = useTranslations('messages');
  const count = useUnread();
  return (
    count > 0 && (
      <span className="bg-danger-soft text-danger ml-auto rounded-full px-2 text-xs leading-5 font-semibold tabular-nums">
        {count}
        <span className="sr-only">{` ${t('waiting')}`}</span>
      </span>
    )
  );
}
