import type { Chat, ChatEvent, ChatMessage } from '@armoosa/contracts';
import { useTranslations } from 'next-intl';

/** Names and events of chats as people read them. */
export function useChatText() {
  const t = useTranslations('messages');
  const eventText = ({ isOwn, authorName, text }: ChatMessage, event: ChatEvent): string =>
    t(`events.${event}`, { who: isOwn ? 'own' : 'other', author: authorName, text });
  /** The office shares a conversation with a driver, so it names everybody. */
  const pinText = ({ authorName, text }: { authorName: string; text: string }): string =>
    t('events.PINNED', { who: 'other', author: authorName, text });
  return {
    pinText,
    titleOf: ({ name, others }: Chat): string => name ?? others[0]?.name ?? t('gone'),
    eventText,
    /** One line for the list. */
    previewOf: ({ last }: Chat): string => {
      if (last === null) {
        return t('none');
      }
      if (last.event !== null) {
        return eventText(last, last.event);
      }
      const author = last.isOwn ? t('you') : (last.authorName.split(' ')[0] ?? '');
      return t('lastOf', { author, text: last.text });
    },
  };
}
