'use client';

import { FIRST_MESSAGES, MOST_MESSAGES, type Pin } from '@armoosa/contracts';
import { ArrowLeft, Pin as PinIcon, PinOff } from 'lucide-react';
import type { UseMutationResult } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import { Button, buttonClasses } from '@/components/button';
import { classes } from '@/components/classes';
import { Notice, Skeleton } from '@/components/feedback';
import { useErrorText } from '@/lib/use-error-text';
import { PinnedMessages } from './pinned-messages';
import type { PinChange } from './queries';

/** Tells the server what somebody has really seen. */
export function useReadWhenSeen(unreadId: string | undefined, markRead: (id: string) => void) {
  useEffect(() => {
    if (unreadId === undefined) {
      return;
    }
    // A page in the background is open, but nobody reads it.
    const read = () => {
      if (document.visibilityState === 'visible') {
        markRead(unreadId);
      }
    };
    read();
    document.addEventListener('visibilitychange', read);
    return () => document.removeEventListener('visibilitychange', read);
  }, [unreadId, markRead]);
}

export interface ShownMessage {
  readonly id: string;
  readonly side: 'left' | 'right' | 'middle';
  readonly text: string;
  /** Who, when, and who has read it. */
  readonly details: readonly (string | null)[];
}

interface FrameProps {
  readonly title: string;
  readonly text?: string;
  readonly aside?: ReactNode;
  readonly query: {
    readonly isPending: boolean;
    readonly isPlaceholderData: boolean;
    readonly error: unknown;
  };
  readonly messages: readonly ShownMessage[];
  /** Instead of the messages while there are none. */
  readonly empty?: string;
  readonly hasMore: boolean;
  readonly count: number;
  readonly onCount: (count: number) => void;
  readonly pins: readonly Pin[];
  /** Missing for people who may only read. */
  readonly pinning: UseMutationResult<void, Error, PinChange> | undefined;
  readonly children: ReactNode;
}

export const FIRST_COUNT = FIRST_MESSAGES;

/** One opened conversation. The form to write is its child. */
export function Frame({
  title,
  text,
  aside,
  query,
  messages,
  empty,
  hasMore,
  count,
  onCount,
  pins,
  pinning,
  children,
}: FrameProps) {
  const t = useTranslations('messages');
  const errorText = useErrorText();
  const pathname = usePathname();
  const list = useRef<HTMLDivElement>(null);

  const lastId = messages.at(-1)?.id;
  // The newest message is what counts. Older ones are loaded without jumping down again.
  useLayoutEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [lastId]);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="border-line flex min-h-16 items-center gap-3 border-b px-4 py-2.5">
        <Link
          href={pathname}
          scroll={false}
          aria-label={t('back')}
          className={buttonClasses('quiet', 'size-9 -ml-2 md:hidden')}
        >
          <ArrowLeft aria-hidden className="size-5" />
        </Link>
        <div className="min-w-0">
          <h2 className="truncate font-semibold">{title}</h2>
          {text !== undefined && <p className="text-muted truncate text-xs">{text}</p>}
        </div>
        {aside !== undefined && <div className="ml-auto flex shrink-0 gap-1">{aside}</div>}
      </header>
      <PinnedMessages pins={pins} pinning={pinning} />
      {pinning?.isError === true && <Notice tone="danger">{errorText(pinning.error)}</Notice>}
      <div ref={list} className="bg-canvas flex flex-1 flex-col gap-3 overflow-y-auto p-4">
        {query.error !== null && <Notice tone="danger">{errorText(query.error)}</Notice>}
        {query.isPending && <Skeleton />}
        {!query.isPending && query.error === null && messages.length === 0 && (
          <p className="text-muted m-auto text-center">{empty ?? t('none')}</p>
        )}
        {hasMore && count < MOST_MESSAGES && (
          <Button
            className="self-center"
            busy={query.isPlaceholderData}
            onClick={() => onCount(Math.min(count * 4, MOST_MESSAGES))}
          >
            {t('older')}
          </Button>
        )}
        {messages.map(({ id, side, text: content, details }) => {
          const line = details.filter((part) => part !== null).join(' · ');
          const isPinned = pins.some((pin) => pin.id === id);
          return side === 'middle' ? (
            <p key={id} className="text-muted self-center px-4 text-center text-xs">
              {`${content} · ${line}`}
            </p>
          ) : (
            <div
              key={id}
              className={classes(
                'flex max-w-[85%] flex-col gap-1',
                side === 'left' ? 'items-start self-start' : 'items-end self-end',
              )}
            >
              <div
                className={classes(
                  'message-line flex items-center gap-1',
                  side === 'right' && 'flex-row-reverse',
                )}
              >
                <p
                  className={classes(
                    'min-w-0 rounded-2xl px-3.5 py-2 break-words whitespace-pre-wrap',
                    side === 'left' ? 'border-line bg-surface border' : 'bg-accent text-accent-ink',
                  )}
                >
                  {content}
                </p>
                {pinning !== undefined && (
                  <Button
                    iconOnly
                    variant="quiet"
                    title={t(isPinned ? 'unpin' : 'pin')}
                    aria-label={t(isPinned ? 'unpin' : 'pin')}
                    disabled={pinning.isPending}
                    className="pin-button"
                    onClick={() => pinning.mutate({ id, isPinned: !isPinned })}
                  >
                    {isPinned ? (
                      <PinOff aria-hidden className="size-4" />
                    ) : (
                      <PinIcon aria-hidden className="size-4" />
                    )}
                  </Button>
                )}
              </div>
              <p className="text-muted flex items-center gap-1 px-1 text-xs">
                {isPinned && <PinIcon aria-label={t('pinned')} className="size-3 shrink-0" />}
                {line}
              </p>
            </div>
          );
        })}
      </div>
      <footer className="border-line border-t p-4">{children}</footer>
    </div>
  );
}
