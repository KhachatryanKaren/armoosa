'use client';

import type { MessageThread } from '@armoosa/contracts';
import { Phone } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { buttonClasses } from '@/components/button';
import { useCompany } from '@/features/auth/session';
import { phoneText } from '@/lib/format';
import { FIRST_COUNT, Frame, useReadWhenSeen } from './frame';
import { MessageForm } from './message-form';
import { useMomentText } from './moment-text';
import { useConversation, usePinMessage, useReadDriver, useSendToDrivers } from './queries';
import { useChatText } from './use-chat-text';

/** The whole office shares the messages with a driver. */
export function DriverConversation({ thread }: { thread: MessageThread }) {
  const t = useTranslations('messages');
  const momentText = useMomentText();
  const { pinText } = useChatText();
  const mayWrite = useCompany().can('dispatch:edit');
  const { driverId, driverName, phone, hasLogin } = thread;
  const [count, setCount] = useState(FIRST_COUNT);
  const conversation = useConversation(driverId, count);
  const { mutate: markRead } = useReadDriver(driverId);
  const send = useSendToDrivers();
  const pinning = usePinMessage('messages');
  const { messages = [], hasMore = false, pins = [] } = conversation.data ?? {};

  const unread = messages.findLast(({ byDriver, readAt }) => byDriver && readAt === null);
  useReadWhenSeen(mayWrite ? unread?.id : undefined, markRead);

  return (
    <Frame
      title={driverName}
      text={t('withOffice')}
      aside={
        phone !== null && (
          <a href={`tel:${phone}`} className={buttonClasses('quiet', 'min-h-9 px-3')}>
            <Phone aria-hidden className="size-4" />
            {phoneText(phone)}
          </a>
        )
      }
      query={conversation}
      hasMore={hasMore}
      count={count}
      onCount={setCount}
      pins={pins}
      pinning={mayWrite ? pinning : undefined}
      messages={messages.map((message) => {
        const { id, byDriver, authorName, event, text, sentAt, readAt, readByName } = message;
        return event !== null
          ? { id, side: 'middle', text: pinText(message), details: [momentText(sentAt)] }
          : {
              id,
              side: byDriver ? 'left' : 'right',
              text,
              details: [
                byDriver ? null : authorName,
                momentText(sentAt),
                readAt === null
                  ? byDriver
                    ? null
                    : t('notRead')
                  : byDriver
                    ? t('readBy', { name: readByName ?? '' })
                    : t('readAt', { time: momentText(readAt) }),
              ],
            };
      })}
    >
      {!hasLogin ? (
        <p className="text-muted">{t('noLogin')}</p>
      ) : mayWrite ? (
        <MessageForm
          action={t('send')}
          onSend={(message) => send.mutateAsync({ ...message, driverIds: [driverId] })}
        />
      ) : (
        <p className="text-muted">{t('onlyRead')}</p>
      )}
    </Frame>
  );
}
