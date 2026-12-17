'use client';

import { FIRST_MESSAGES, MOST_MESSAGES, type MessageThread } from '@armoosa/contracts';
import { ArrowLeft, Phone, Send } from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Button, buttonClasses } from '@/components/button';
import { classes } from '@/components/classes';
import { EmptyState, Notice, Skeleton } from '@/components/feedback';
import { Checkbox } from '@/components/field';
import { Page, Panel } from '@/components/layout';
import { Sheet } from '@/components/sheet';
import { useCompany } from '@/features/auth/session';
import { phoneText, todayIn, useFormat } from '@/lib/format';
import { useErrorText } from '@/lib/use-error-text';
import { MessageForm } from './message-form';
import { useConversation, useReadMessages, useThreads } from './queries';

/** The time of today, and the day with the time before that. */
function useMomentText() {
  const format = useFormat();
  const { timezone } = useCompany().company;
  return (moment: string) =>
    todayIn(timezone, new Date(moment)) === format.today
      ? format.time(moment)
      : format.moment(moment);
}

export function MessagesPage() {
  const t = useTranslations('messages');
  const records = useTranslations('records');
  const errorText = useErrorText();
  const { can } = useCompany();
  const wanted = useSearchParams().get('driver');
  const threads = useThreads();
  const [isWritingToMany, setIsWritingToMany] = useState(false);

  if (!can('dispatch:view')) {
    return <EmptyState title={records('noAccessTitle')} text={records('noAccessText')} />;
  }
  const { data = [] } = threads;
  const opened = data.find(({ driverId }) => driverId === wanted);
  const reachable = data.filter(({ hasLogin }) => hasLogin);

  return (
    <Page
      title={t('title')}
      text={t('text')}
      actions={
        can('dispatch:edit') &&
        reachable.length > 1 && (
          <Button onClick={() => setIsWritingToMany(true)}>
            <Send aria-hidden className="size-4" />
            {t('toMany')}
          </Button>
        )
      }
    >
      {threads.isError && <Notice tone="danger">{errorText(threads.error)}</Notice>}
      {threads.isPending && (
        <Panel>
          <Skeleton />
        </Panel>
      )}
      {threads.data?.length === 0 && (
        <Panel>
          <EmptyState title={t('noDrivers')} text={t('noDriversText')} />
        </Panel>
      )}
      {data.length > 0 && (
        <div className="grid gap-5 md:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
          {/* A phone has room for the list or for one conversation. */}
          <Panel className={classes('overflow-hidden', opened !== undefined && 'max-md:hidden')}>
            <ThreadList threads={data} openedId={opened?.driverId} />
          </Panel>
          <Panel className={classes('overflow-hidden', opened === undefined && 'max-md:hidden')}>
            {opened === undefined ? (
              <EmptyState title={t('choose')} />
            ) : (
              <Conversation key={opened.driverId} thread={opened} />
            )}
          </Panel>
        </div>
      )}
      {isWritingToMany && (
        <ManyDrivers drivers={reachable} onClose={() => setIsWritingToMany(false)} />
      )}
    </Page>
  );
}

interface ThreadListProps {
  readonly threads: readonly MessageThread[];
  readonly openedId: string | undefined;
}

function ThreadList({ threads, openedId }: ThreadListProps) {
  const t = useTranslations('messages');
  const pathname = usePathname();
  const momentText = useMomentText();
  return (
    <ul className="divide-line max-h-[calc(100dvh-14rem)] divide-y overflow-y-auto">
      {threads.map(({ driverId, driverName, unread, last }) => (
        <li key={driverId}>
          <Link
            href={`${pathname}?driver=${driverId}`}
            scroll={false}
            aria-current={driverId === openedId ? 'true' : undefined}
            className={classes(
              'flex flex-col gap-0.5 px-4 py-3 transition-colors',
              driverId === openedId ? 'bg-accent-soft' : 'hover:bg-canvas',
            )}
          >
            <span className="flex items-baseline justify-between gap-3">
              <span className="truncate font-semibold">{driverName}</span>
              {last !== null && (
                <span className="text-muted shrink-0 text-xs">{momentText(last.sentAt)}</span>
              )}
            </span>
            <span className="flex items-center justify-between gap-3">
              <span className={classes('truncate', unread > 0 ? 'font-semibold' : 'text-muted')}>
                {last === null
                  ? t('none')
                  : last.byDriver
                    ? last.text
                    : t('lastOfOffice', { text: last.text })}
              </span>
              {unread > 0 && (
                <span className="bg-danger text-surface min-w-5 shrink-0 rounded-full px-1.5 text-center text-xs leading-5 font-bold tabular-nums">
                  {unread}
                  <span className="sr-only">{` ${t('waiting')}`}</span>
                </span>
              )}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function Conversation({ thread }: { thread: MessageThread }) {
  const t = useTranslations('messages');
  const errorText = useErrorText();
  const momentText = useMomentText();
  const { can } = useCompany();
  const pathname = usePathname();
  const { driverId, driverName, phone, hasLogin } = thread;
  const [count, setCount] = useState(FIRST_MESSAGES);
  const conversation = useConversation(driverId, count);
  const { mutate: markRead } = useReadMessages(driverId);
  const list = useRef<HTMLDivElement>(null);
  const { messages = [], hasMore = false } = conversation.data ?? {};
  const mayWrite = can('dispatch:edit');

  const lastId = messages.at(-1)?.id;
  // The newest message is what counts. Older ones are loaded without jumping down again.
  useLayoutEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [lastId]);

  const unreadId = messages.findLast(({ byDriver, readAt }) => byDriver && readAt === null)?.id;
  useEffect(() => {
    if (!mayWrite || unreadId === undefined) {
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
  }, [mayWrite, unreadId, markRead]);

  return (
    <div className="flex h-[calc(100dvh-14rem)] min-h-96 flex-col">
      <header className="border-line flex items-center gap-3 border-b px-4 py-3">
        <Link
          href={pathname}
          scroll={false}
          aria-label={t('back')}
          className={buttonClasses('quiet', 'size-9 -ml-2 md:hidden')}
        >
          <ArrowLeft aria-hidden className="size-5" />
        </Link>
        <h2 className="min-w-0 truncate font-semibold">{driverName}</h2>
        {phone !== null && (
          <a href={`tel:${phone}`} className={buttonClasses('quiet', 'ml-auto min-h-9 px-3')}>
            <Phone aria-hidden className="size-4" />
            {phoneText(phone)}
          </a>
        )}
      </header>
      <div ref={list} className="bg-canvas flex flex-1 flex-col gap-3 overflow-y-auto p-4">
        {conversation.isError && <Notice tone="danger">{errorText(conversation.error)}</Notice>}
        {conversation.isPending && <Skeleton />}
        {conversation.data !== undefined && messages.length === 0 && (
          <p className="text-muted m-auto">{t('none')}</p>
        )}
        {hasMore && count < MOST_MESSAGES && (
          <Button
            className="self-center"
            busy={conversation.isPlaceholderData}
            onClick={() => setCount(Math.min(count * 4, MOST_MESSAGES))}
          >
            {t('older')}
          </Button>
        )}
        {messages.map(({ id, byDriver, authorName, text, sentAt, readAt, readByName }) => (
          <div
            key={id}
            className={classes(
              'flex max-w-[85%] flex-col gap-1',
              byDriver ? 'items-start self-start' : 'items-end self-end',
            )}
          >
            <p
              className={classes(
                'rounded-2xl px-3.5 py-2 break-words whitespace-pre-wrap',
                byDriver ? 'border-line bg-surface border' : 'bg-accent text-accent-ink',
              )}
            >
              {text}
            </p>
            <p className="text-muted px-1 text-xs">
              {[
                byDriver ? null : authorName,
                momentText(sentAt),
                readAt === null
                  ? byDriver
                    ? null
                    : t('notRead')
                  : byDriver
                    ? t('readBy', { name: readByName ?? '' })
                    : t('readAt', { time: momentText(readAt) }),
              ]
                .filter((part) => part !== null)
                .join(' · ')}
            </p>
          </div>
        ))}
      </div>
      <footer className="border-line border-t p-4">
        {!hasLogin ? (
          <p className="text-muted">{t('noLogin')}</p>
        ) : mayWrite ? (
          <MessageForm driverIds={[driverId]} />
        ) : (
          <p className="text-muted">{t('onlyRead')}</p>
        )}
      </footer>
    </div>
  );
}

interface ManyDriversProps {
  readonly drivers: readonly MessageThread[];
  readonly onClose: () => void;
}

/** One text for several drivers, for example about the weather. */
function ManyDrivers({ drivers, onClose }: ManyDriversProps) {
  const t = useTranslations('messages');
  const [chosen, setChosen] = useState<readonly string[]>(() =>
    drivers.map(({ driverId }) => driverId),
  );
  const isAll = chosen.length === drivers.length;
  return (
    <Sheet title={t('toMany')} closeLabel={t('close')} onClose={onClose}>
      <div className="flex min-h-0 flex-col gap-4 p-5">
        <p className="text-muted">{t('toManyText')}</p>
        <fieldset className="border-line min-h-0 overflow-y-auto rounded-lg border px-4 py-2">
          <legend className="sr-only">{t('drivers')}</legend>
          <Checkbox
            label={<span className="font-semibold">{t('all')}</span>}
            checked={isAll}
            onChange={() => setChosen(isAll ? [] : drivers.map(({ driverId }) => driverId))}
          />
          {drivers.map(({ driverId, driverName }) => (
            <Checkbox
              key={driverId}
              label={driverName}
              checked={chosen.includes(driverId)}
              onChange={({ target }) =>
                setChosen(
                  target.checked
                    ? [...chosen, driverId]
                    : chosen.filter((other) => other !== driverId),
                )
              }
            />
          ))}
        </fieldset>
        <MessageForm driverIds={chosen} onSent={onClose} />
      </div>
    </Sheet>
  );
}
