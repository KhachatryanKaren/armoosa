import type { Pin } from '@armoosa/contracts';
import type { UseMutationResult } from '@tanstack/react-query';
import { ChevronDown, Pin as PinIcon, PinOff } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/button';
import { classes } from '@/components/classes';
import { useMomentText } from './moment-text';
import type { PinChange } from './queries';

interface PinnedMessagesProps {
  readonly pins: readonly Pin[];
  readonly pinning: UseMutationResult<void, Error, PinChange> | undefined;
}

/** On top of a conversation: the last pin in one line, and all of them when it is opened. */
export function PinnedMessages({ pins, pinning }: PinnedMessagesProps) {
  const t = useTranslations('messages');
  const momentText = useMomentText();
  const [isOpen, setIsOpen] = useState(false);
  const [newest] = pins;
  if (newest === undefined) {
    return null;
  }
  return (
    <section aria-label={t('pinned')} className="border-line bg-accent-soft border-b">
      <button
        type="button"
        aria-expanded={isOpen}
        title={t(isOpen ? 'hidePins' : 'showPins')}
        className="flex min-h-10 w-full items-center gap-2 px-4 py-2 text-left"
        onClick={() => setIsOpen(!isOpen)}
      >
        <PinIcon aria-hidden className="text-accent size-4 shrink-0" />
        <span className="text-accent shrink-0 font-semibold">
          {pins.length === 1 ? t('pinned') : t('pinsMore', { count: pins.length })}
        </span>
        <span className="min-w-0 flex-1 truncate">{!isOpen && newest.text}</span>
        <ChevronDown
          aria-hidden
          className={classes('text-muted size-4 shrink-0', isOpen && 'rotate-180')}
        />
      </button>
      {isOpen && (
        <ul className="flex max-h-60 flex-col gap-2 overflow-y-auto px-4 pb-3">
          {pins.map(({ id, authorName, text, sentAt, pinnedByName }) => (
            <li
              key={id}
              className="border-line bg-surface flex items-start gap-2 rounded-lg border py-2 pr-1.5 pl-3"
            >
              <div className="min-w-0 flex-1">
                <p className="break-words whitespace-pre-wrap">{text}</p>
                <p className="text-muted text-xs">
                  {t('pinDetails', {
                    author: authorName,
                    time: momentText(sentAt),
                    name: pinnedByName,
                  })}
                </p>
              </div>
              {pinning !== undefined && (
                <Button
                  iconOnly
                  variant="quiet"
                  title={t('unpin')}
                  aria-label={t('unpin')}
                  disabled={pinning.isPending}
                  onClick={() => pinning.mutate({ id, isPinned: false })}
                >
                  <PinOff aria-hidden className="size-4" />
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
