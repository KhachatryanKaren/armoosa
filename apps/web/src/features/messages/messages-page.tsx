'use client';

import { MessagesSquare, SquarePen, UsersRound } from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { Button } from '@/components/button';
import { classes } from '@/components/classes';
import { Notice, Skeleton } from '@/components/feedback';
import { SearchInput } from '@/components/field';
import { Page, Panel } from '@/components/layout';
import { useCompany } from '@/features/auth/session';
import { todayIn, useFormat } from '@/lib/format';
import { useErrorText } from '@/lib/use-error-text';
import { Avatar } from './avatar';
import { ChatConversation } from './chat-conversation';
import { ComposeSheet } from './compose-sheet';
import { DriverConversation } from './driver-conversation';
import { GroupSheet } from './group-sheet';
import { useChats, useThreads } from './queries';
import { useChatText } from './use-chat-text';

interface Row {
  /** The end of the address that opens it. */
  readonly query: string;
  readonly title: string;
  readonly isGroup: boolean;
  readonly preview: string;
  readonly sentAt: string | null;
  readonly unread: number;
}

/** The opened conversation is in the address, so the board can lead to it. */
export function MessagesPage() {
  const t = useTranslations('messages');
  const errorText = useErrorText();
  const { can } = useCompany();
  const params = useSearchParams();
  const threads = useThreads();
  const chats = useChats();
  const { titleOf, previewOf } = useChatText();
  const [search, setSearch] = useState('');
  const [sheet, setSheet] = useState<'compose' | 'group' | null>(null);

  const thread = threads.data?.find(({ driverId }) => driverId === params.get('driver'));
  const chat = chats.data?.find(({ id }) => id === params.get('chat'));
  const opened = thread ?? chat;
  const isPending = chats.isPending || (threads.isPending && can('dispatch:view'));
  const error = chats.error ?? threads.error;

  const rows: readonly Row[] = [
    ...(threads.data ?? []).map(({ driverId, driverName, last, unread }) => ({
      query: `driver=${driverId}`,
      title: driverName,
      isGroup: false,
      preview:
        last === null
          ? t('none')
          : last.byDriver
            ? last.text
            : t('lastOf', { author: t('office'), text: last.text }),
      sentAt: last?.sentAt ?? null,
      unread,
    })),
    ...(chats.data ?? [])
      // A colleague who was only chosen, and got nothing yet.
      .filter(({ id, last }) => last !== null || id === chat?.id)
      .map((one) => ({
        query: `chat=${one.id}`,
        title: titleOf(one),
        isGroup: one.name !== null,
        preview: previewOf(one),
        sentAt: one.last?.sentAt ?? null,
        unread: one.unread,
      })),
  ].sort((one, other) => (other.sentAt ?? '').localeCompare(one.sentAt ?? ''));
  const shown = rows.filter(({ title }) =>
    title.toLowerCase().includes(search.trim().toLowerCase()),
  );

  return (
    <Page title={t('title')} text={t('text')}>
      <Panel className="h-[calc(100dvh-7.5rem)] min-h-96 overflow-hidden md:h-[calc(100dvh-9rem)]">
        <div className="grid h-full grid-rows-[minmax(0,1fr)] md:grid-cols-[minmax(0,21rem)_minmax(0,1fr)]">
          {/* A phone has room for the list or for one conversation. */}
          <div
            className={classes(
              'border-line flex min-h-0 flex-col md:border-r',
              opened !== undefined && 'max-md:hidden',
            )}
          >
            <header className="flex items-center gap-1 px-3 pt-3 pb-2">
              {/* The heading of the page itself is only read aloud. */}
              <p aria-hidden className="mr-auto text-base font-semibold">
                {t('title')}
              </p>
              {can('dispatch:edit') && (
                <Button
                  iconOnly
                  variant="quiet"
                  title={t('newGroup')}
                  aria-label={t('newGroup')}
                  onClick={() => setSheet('group')}
                >
                  <UsersRound aria-hidden className="size-4.5" />
                </Button>
              )}
              <Button
                iconOnly
                variant="quiet"
                title={t('newMessage')}
                aria-label={t('newMessage')}
                onClick={() => setSheet('compose')}
              >
                <SquarePen aria-hidden className="size-4.5" />
              </Button>
            </header>
            <div className="px-3 pb-2">
              <SearchInput label={t('search')} value={search} onChange={setSearch} />
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto px-1.5 pb-2">
              {error !== null && <Notice tone="danger">{errorText(error)}</Notice>}
              {isPending && <Skeleton />}
              {!isPending && shown.length === 0 && (
                <p className="text-muted px-3 py-6 text-center">
                  {t(rows.length === 0 ? 'empty' : 'nothingFound')}
                </p>
              )}
              <ConversationList rows={shown} current={params.toString()} />
            </div>
          </div>
          <div className={classes('min-h-0 min-w-0', opened === undefined && 'max-md:hidden')}>
            {thread !== undefined ? (
              <DriverConversation key={thread.driverId} thread={thread} />
            ) : chat !== undefined ? (
              <ChatConversation key={chat.id} chat={chat} />
            ) : (
              <div className="bg-canvas text-muted flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
                <MessagesSquare aria-hidden className="size-10" strokeWidth={1.5} />
                {t('choose')}
              </div>
            )}
          </div>
        </div>
      </Panel>
      {sheet === 'compose' && (
        <ComposeSheet
          drivers={
            can('dispatch:edit') ? (threads.data ?? []).filter(({ hasLogin }) => hasLogin) : []
          }
          onGroup={() => setSheet('group')}
          onClose={() => setSheet(null)}
        />
      )}
      {sheet === 'group' && <GroupSheet group={null} onClose={() => setSheet(null)} />}
    </Page>
  );
}

function ConversationList({ rows, current }: { rows: readonly Row[]; current: string }) {
  const t = useTranslations('messages');
  const format = useFormat();
  const { timezone } = useCompany().company;
  const pathname = usePathname();
  const when = (moment: string) =>
    todayIn(timezone, new Date(moment)) === format.today
      ? format.time(moment)
      : format.monthDay(moment);

  return (
    <ul className="flex flex-col gap-0.5">
      {rows.map(({ query, title, isGroup, preview, sentAt, unread }) => (
        <li key={query}>
          <Link
            href={`${pathname}?${query}`}
            scroll={false}
            prefetch={false}
            aria-current={query === current ? 'true' : undefined}
            className={classes(
              'flex items-center gap-2.5 rounded-lg px-2 py-2 transition-colors',
              query === current ? 'bg-accent-soft' : 'hover:bg-canvas',
            )}
          >
            <Avatar name={title} isGroup={isGroup} />
            <span className="min-w-0 flex-1">
              <span className="flex items-baseline justify-between gap-3">
                <span className="truncate font-semibold">{title}</span>
                {sentAt !== null && (
                  <span className="text-muted shrink-0 text-xs">{when(sentAt)}</span>
                )}
              </span>
              <span className="flex items-center justify-between gap-3">
                <span
                  className={classes(
                    'truncate text-[0.8125rem]',
                    unread > 0 ? 'font-semibold' : 'text-muted',
                  )}
                >
                  {preview}
                </span>
                {unread > 0 && (
                  <span className="bg-danger text-surface min-w-5 shrink-0 rounded-full px-1.5 text-center text-xs leading-5 font-bold tabular-nums">
                    {unread}
                    <span className="sr-only">{` ${t('waiting')}`}</span>
                  </span>
                )}
              </span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
