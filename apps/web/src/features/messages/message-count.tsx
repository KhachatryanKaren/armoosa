import { useTranslations } from 'next-intl';
import { unreadIn, useThreads } from './queries';

/** How many messages of drivers nobody has read. */
export function MessageCount() {
  const t = useTranslations('messages');
  const count = unreadIn(useThreads().data ?? []);
  return (
    count > 0 && (
      <span className="bg-danger-soft text-danger ml-auto rounded-full px-2 text-xs leading-5 font-semibold tabular-nums">
        {count}
        <span className="sr-only">{` ${t('waiting')}`}</span>
      </span>
    )
  );
}
