'use client';

import { Phone } from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useState } from 'react';
import { buttonClasses } from '@/components/button';
import { useCompany } from '@/features/auth/session';
import { phoneText } from '@/lib/format';
import { FIRST_COUNT, Frame, useReadWhenSeen } from './frame';
import { MessageForm } from './message-form';
import { useMomentText } from './moment-text';
import { useOpenedTripChat, usePinMessage, useReadTripChat, useSendToTripChat } from './queries';
import { useChatText } from './use-chat-text';

/** The driver of one trip and the whole office. */
export function TripConversation({ tripId }: { tripId: string }) {
  const t = useTranslations('messages');
  const momentText = useMomentText();
  const { pinText } = useChatText();
  const { can, company } = useCompany();
  const mayWrite = can('dispatch:edit');
  const [count, setCount] = useState(FIRST_COUNT);
  const opened = useOpenedTripChat(tripId, count);
  const { mutate: markRead } = useReadTripChat(tripId);
  const send = useSendToTripChat(tripId);
  const pinning = usePinMessage('trip-chats');
  const {
    number = '',
    driver = null,
    messages = [],
    hasMore = false,
    pins = [],
  } = opened.data ?? {};

  const unread = messages.findLast(({ byDriver, readAt }) => byDriver && readAt === null);
  useReadWhenSeen(mayWrite ? unread?.id : undefined, markRead);

  return (
    <Frame
      title={t('trip', { number })}
      {...(opened.data !== undefined && {
        text: driver === null ? t('tripNoDriver') : t('tripPeople', { driver: driver.name }),
      })}
      aside={
        <>
          {driver?.phone != null && (
            <a
              href={`tel:${driver.phone}`}
              aria-label={phoneText(driver.phone)}
              className={buttonClasses('quiet', 'min-h-9 px-3')}
            >
              <Phone aria-hidden className="size-4" />
              <span className="max-sm:hidden">{phoneText(driver.phone)}</span>
            </a>
          )}
          {can('trips:view') && (
            <Link
              href={`/${company.slug}/trips?open=${tripId}`}
              className={buttonClasses('secondary', 'min-h-9 px-3.5')}
            >
              {t('openTrip')}
            </Link>
          )}
        </>
      }
      query={opened}
      empty={t('tripEmpty')}
      hasMore={hasMore}
      count={count}
      onCount={setCount}
      pins={pins}
      pinning={mayWrite ? pinning : undefined}
      messages={messages.map((message) => {
        const { id, byDriver, readAt } = message;
        if (message.event !== null) {
          const details = [momentText(message.sentAt)];
          return { id, side: 'middle', text: pinText(message), details };
        }
        return {
          id,
          side: byDriver ? 'left' : 'right',
          text: message.text,
          details: [
            message.authorName,
            // The trip had another driver then.
            byDriver || message.driverId === driver?.id
              ? null
              : t('toDriver', { name: message.driverName }),
            momentText(message.sentAt),
            readAt === null
              ? byDriver
                ? null
                : t('notRead')
              : byDriver
                ? t('readBy', { name: message.readByName ?? '' })
                : t('readAt', { time: momentText(readAt) }),
          ],
        };
      })}
    >
      {opened.data === undefined ? null : driver === null ? (
        <p className="text-muted">{t('tripNobody')}</p>
      ) : !driver.hasLogin ? (
        <p className="text-muted">{t('noLogin')}</p>
      ) : mayWrite ? (
        <MessageForm
          action={t('send')}
          onSend={(message) => send.mutateAsync({ ...message, driverId: driver.id })}
        />
      ) : (
        <p className="text-muted">{t('onlyRead')}</p>
      )}
    </Frame>
  );
}
