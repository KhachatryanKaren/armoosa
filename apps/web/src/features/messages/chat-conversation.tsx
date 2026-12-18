'use client';

import type { Chat } from '@armoosa/contracts';
import { UsersRound } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/button';
import { FIRST_COUNT, Frame, useReadWhenSeen } from './frame';
import { GroupSheet } from './group-sheet';
import { MessageForm } from './message-form';
import { useMomentText } from './moment-text';
import { useOpenedChat, usePinInChat, useReadChat, useSendToChat } from './queries';
import { useChatText } from './use-chat-text';

export function ChatConversation({ chat }: { chat: Chat }) {
  const t = useTranslations('messages');
  const { titleOf, eventText } = useChatText();
  const momentText = useMomentText();
  const { id, name, others } = chat;
  const [count, setCount] = useState(FIRST_COUNT);
  const [showsGroup, setShowsGroup] = useState(false);
  const opened = useOpenedChat(id, count);
  const { mutate: markRead } = useReadChat(id);
  const send = useSendToChat(id);
  const pinning = usePinInChat(id);
  const { messages = [], hasMore = false, pins = [], reads = [] } = opened.data ?? {};

  const lastId = messages.findLast(({ isOwn, event }) => !isOwn && event === null)?.id;
  useReadWhenSeen(chat.unread > 0 ? lastId : undefined, markRead);

  // Under the newest own message. Who has seen it has also seen the ones before.
  const newestOwn = messages.findLast(({ isOwn, event }) => isOwn && event === null)?.id;
  const readers = reads
    .filter(({ lastId: seen }) => seen !== null && newestOwn !== undefined && seen >= newestOwn)
    .map((reader) => reader.name);
  const readText =
    readers.length === 0
      ? t('notRead')
      : name !== null && readers.length === reads.length
        ? t('readByAll')
        : t('readBy', { name: readers.join(', ') });

  return (
    <Frame
      title={titleOf(chat)}
      {...(name !== null && {
        text: [t('you'), ...others.map((person) => person.name)].join(', '),
        aside: (
          <Button variant="quiet" onClick={() => setShowsGroup(true)}>
            <UsersRound aria-hidden className="size-4" />
            {t('people', { count: others.length + 1 })}
          </Button>
        ),
      })}
      query={opened}
      hasMore={hasMore}
      count={count}
      onCount={setCount}
      pins={pins}
      pinning={pinning}
      messages={messages.map((message) => ({
        id: message.id,
        side: message.event !== null ? 'middle' : message.isOwn ? 'right' : 'left',
        text: message.event === null ? message.text : eventText(message, message.event),
        details: [
          message.event === null && !message.isOwn && name !== null ? message.authorName : null,
          momentText(message.sentAt),
          message.id === newestOwn ? readText : null,
        ],
      }))}
    >
      {others.length === 0 ? (
        <p className="text-muted">{t('nobodyElse')}</p>
      ) : (
        <MessageForm action={t('send')} onSend={send.mutateAsync} />
      )}
      {showsGroup && <GroupSheet group={chat} onClose={() => setShowsGroup(false)} />}
    </Frame>
  );
}
