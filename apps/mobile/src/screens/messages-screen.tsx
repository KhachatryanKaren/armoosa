import {
  conversationSchema,
  driverChatsSchema,
  driverTripChatSchema,
  MOST_MESSAGE_LETTERS,
  openedChatSchema,
  type Conversation,
  type DriverChats,
  type Pin,
} from '@armoosa/contracts';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, ScrollView, View } from 'react-native';
import type { Account } from '../lib/account';
import { api } from '../lib/api';
import { RefusedError } from '../lib/api-errors';
import { formatMoment } from '../lib/format';
import { randomId } from '../lib/random-id';
import { useColors } from '../theme';
import { errorText, texts } from '../texts';
import { Button, Input, Label, Notice } from '../ui';

interface MessageNoticeProps {
  readonly unread: number;
  readonly onOpen: () => void;
}

/** Stays above the screen, like a changed plan, until the driver opens the messages. */
export function MessageNotice({ unread, onOpen }: MessageNoticeProps) {
  return (
    unread > 0 && (
      <View style={{ padding: 16, paddingBottom: 0 }}>
        <Notice tone="accent">
          <Label tone="accent" strong>
            {texts.messages.unread(unread)}
          </Label>
          <Button title={texts.messages.read} onPress={onOpen} />
        </Notice>
      </View>
    )
  );
}

interface MessagesScreenProps {
  readonly account: Account;
  readonly timezone: string;
  /** Changes whenever the office may have written something. */
  readonly version: unknown;
  /** Opened from this trip, and back leads to it again. */
  readonly trip: TripPlace | null;
  readonly onRead: () => void;
  readonly onBack: () => void;
}

export interface TripPlace {
  readonly id: string;
  readonly number: number;
}

/** One conversation as the screen shows it. */
interface Shown {
  readonly messages: readonly {
    readonly id: string;
    readonly isOwn: boolean;
    readonly isEvent: boolean;
    readonly text: string;
    readonly details: readonly (string | null)[];
  }[];
  /** The newest message that the driver has not seen yet. */
  readonly unreadId: string | null;
  readonly pins: readonly Pin[];
  readonly mayWrite: boolean;
}

/** Where a conversation is on the server. */
interface Place {
  readonly title: string;
  readonly path: string;
  readonly sendPath: string;
  readonly read: (path: string, timezone: string) => Promise<Shown>;
}

function showOffice({ messages, pins }: Conversation, timezone: string, mayWrite: boolean): Shown {
  return {
    messages: messages.map(({ id, byDriver, event, text, authorName, sentAt, readAt }) => ({
      id,
      isOwn: byDriver,
      isEvent: event !== null,
      text: event === null ? text : texts.messages.events[event](authorName, text),
      details: [
        byDriver || event !== null ? null : authorName,
        formatMoment(sentAt, timezone),
        byDriver && readAt !== null ? texts.messages.seen : null,
      ],
    })),
    unreadId: messages.findLast(({ byDriver, readAt }) => !byDriver && readAt === null)?.id ?? null,
    pins,
    mayWrite,
  };
}

const readOffice = async (path: string, timezone: string): Promise<Shown> =>
  showOffice(await api.get(path, conversationSchema), timezone, true);

async function readTrip(path: string, timezone: string): Promise<Shown> {
  const chat = await api.get(path, driverTripChatSchema);
  return showOffice(chat, timezone, chat.mayWrite);
}

/** `hasUnread` comes from the list, because a group does not say it for each message. */
const readChat =
  (hasUnread: boolean) =>
  async (path: string, timezone: string): Promise<Shown> => {
    const { messages, pins } = await api.get(path, openedChatSchema);
    return {
      messages: messages.map(({ id, isOwn, event, text, authorName, sentAt }) => ({
        id,
        isOwn,
        isEvent: event !== null,
        text:
          event === null
            ? text
            : texts.messages.events[event](isOwn ? texts.messages.you : authorName, text),
        details: [isOwn || event !== null ? null : authorName, formatMoment(sentAt, timezone)],
      })),
      unreadId: hasUnread
        ? (messages.findLast(({ isOwn, event }) => !isOwn && event === null)?.id ?? null)
        : null,
      pins,
      mayWrite: true,
    };
  };

const problemOf = (error: unknown): string =>
  error instanceof RefusedError ? error.code : 'unreachable';

/**
 * The messages with the office, also about trips, and the groups of the driver. They need internet, so nothing is
 * saved on the phone.
 */
export function MessagesScreen({
  account,
  timezone,
  version,
  trip,
  onRead,
  onBack,
}: MessagesScreenProps) {
  const path = `companies/${account.companyId}/driver`;
  const [found, setFound] = useState<DriverChats | null>(null);
  const [openedId, setOpenedId] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    let isOld = false;
    api
      .get(`${path}/chats`, driverChatsSchema)
      .then((chats) => {
        if (!isOld) {
          setFound(chats);
          setProblem(null);
        }
      })
      .catch((error: unknown) => {
        if (!isOld) {
          setProblem(problemOf(error));
        }
      });
    return () => {
      isOld = true;
    };
  }, [path, version]);

  const office: Place = {
    title: texts.messages.office,
    path: `${path}/messages`,
    sendPath: `${path}/messages`,
    read: readOffice,
  };
  const placeOfTrip = ({ id, number }: TripPlace): Place => ({
    title: texts.messages.trip(number),
    path: `${path}/trip-chats/${id}`,
    sendPath: `${path}/trip-chats/${id}`,
    read: readTrip,
  });
  const chat = found?.chats.find(({ id }) => id === openedId);
  const tripChat = found?.trips.find(({ tripId }) => tripId === openedId);
  const hasMore = found !== null && found.chats.length + found.trips.length > 0;
  const place =
    chat !== undefined
      ? {
          title: chat.name ?? texts.messages.title,
          path: `${path}/chats/${chat.id}`,
          sendPath: `${path}/chats/${chat.id}/messages`,
          read: readChat(chat.unread > 0),
        }
      : tripChat !== undefined
        ? placeOfTrip({ id: tripChat.tripId, number: tripChat.number })
        : openedId === OFFICE || (openedId === null && found !== null && !hasMore)
          ? office
          : null;

  if (trip !== null) {
    return (
      <ConversationScreen
        place={placeOfTrip(trip)}
        timezone={timezone}
        version={version}
        onRead={onRead}
        backTitle={texts.back}
        onBack={onBack}
      />
    );
  }
  if (place !== null) {
    return (
      <ConversationScreen
        key={place.path}
        place={place}
        timezone={timezone}
        version={found}
        onRead={onRead}
        backTitle={hasMore ? texts.messages.all : texts.back}
        onBack={hasMore ? () => setOpenedId(null) : onBack}
      />
    );
  }
  return (
    <ChatList
      found={found}
      problem={problem}
      // The group was open, and the office has taken the driver out of it.
      isGone={openedId !== null && found !== null}
      onOpen={setOpenedId}
      onBack={onBack}
    />
  );
}

const OFFICE = 'office';

interface ChatListProps {
  readonly found: DriverChats | null;
  readonly problem: string | null;
  readonly isGone: boolean;
  readonly onOpen: (id: string) => void;
  readonly onBack: () => void;
}

function ChatList({ found, problem, isGone, onOpen, onBack }: ChatListProps) {
  const colors = useColors();
  const rows =
    found === null
      ? []
      : [
          { id: OFFICE, name: texts.messages.office, unread: found.officeUnread },
          ...found.trips.map(({ tripId, number, unread }) => ({
            id: tripId,
            name: texts.messages.trip(number),
            unread,
          })),
          ...found.chats.map(({ id, name, unread }) => ({
            id,
            name: name ?? texts.messages.title,
            unread,
          })),
        ];
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 40 }}>
      <Label size="title" strong accessibilityRole="header">
        {texts.messages.title}
      </Label>
      {isGone && <Notice tone="warning">{texts.messages.gone}</Notice>}
      {problem !== null && <ProblemNotice problem={problem} />}
      {found === null && problem === null && <ActivityIndicator color={colors.accent} />}
      {rows.map(({ id, name, unread }) => (
        <Button
          key={id}
          kind={unread > 0 ? 'primary' : 'secondary'}
          title={unread > 0 ? `${name}: ${texts.messages.newInChat(unread)}` : name}
          onPress={() => onOpen(id)}
        />
      ))}
      <Button kind="quiet" title={texts.back} onPress={onBack} />
    </ScrollView>
  );
}

const ProblemNotice = ({ problem }: { readonly problem: string }) => (
  <Notice tone="danger">
    {problem === 'unreachable'
      ? texts.messages.offline
      : problem === 'not_found'
        ? texts.messages.gone
        : errorText(problem)}
  </Notice>
);

interface ConversationScreenProps {
  readonly place: Place;
  readonly timezone: string;
  readonly version: unknown;
  readonly onRead: () => void;
  readonly backTitle: string;
  readonly onBack: () => void;
}

function ConversationScreen({
  place,
  timezone,
  version,
  onRead,
  backTitle,
  onBack,
}: ConversationScreenProps) {
  const colors = useColors();
  const { path, title } = place;
  const [shown, setShown] = useState<Shown | null>(null);
  const [text, setText] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [sentCount, setSentCount] = useState(0);
  /** Stays the same until the server has the message, so a lost answer never doubles it. */
  const requestId = useRef<string | null>(null);
  const list = useRef<ComponentRef<typeof ScrollView>>(null);

  useEffect(() => {
    let isOld = false;
    const read = async () => {
      const found = await place.read(path, timezone);
      if (isOld) {
        return;
      }
      setShown(found);
      setProblem(null);
      if (found.unreadId !== null) {
        await api.send(`${path}/read`, { lastId: found.unreadId });
        onRead();
      }
    };
    read().catch((error: unknown) => {
      if (!isOld) {
        setProblem(problemOf(error));
      }
    });
    return () => {
      isOld = true;
    };
  }, [path, version, sentCount]);

  const send = async () => {
    setIsSending(true);
    requestId.current ??= randomId();
    try {
      await api.send(place.sendPath, { requestId: requestId.current, text });
      requestId.current = null;
      setText('');
      setProblem(null);
      setSentCount((count) => count + 1);
    } catch (error) {
      setProblem(problemOf(error));
    }
    setIsSending(false);
  };

  return (
    <View style={{ flex: 1 }}>
      {shown !== null && shown.pins.length > 0 && <PinnedMessages pins={shown.pins} />}
      <ScrollView
        ref={list}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 40 }}
        onContentSizeChange={() => list.current?.scrollToEnd({ animated: false })}
      >
        <Label size="title" strong accessibilityRole="header">
          {title}
        </Label>
        {shown === null && problem === null && <ActivityIndicator color={colors.accent} />}
        {shown?.messages.length === 0 && <Label tone="muted">{texts.messages.none}</Label>}
        {shown?.messages.map(({ id, isOwn, isEvent, text: content, details }) => {
          const line = details.filter((part) => part !== null).join(', ');
          return isEvent ? (
            <Label key={id} size="small" tone="muted" style={{ textAlign: 'center' }}>
              {`${content}, ${line}`}
            </Label>
          ) : (
            <View
              key={id}
              style={{
                alignSelf: isOwn ? 'flex-end' : 'flex-start',
                maxWidth: '88%',
                paddingHorizontal: 14,
                paddingVertical: 10,
                gap: 4,
                borderRadius: 14,
                borderWidth: 1,
                borderColor: isOwn ? colors.accentSoft : colors.line,
                backgroundColor: isOwn ? colors.accentSoft : colors.surface,
              }}
            >
              <Label>{content}</Label>
              <Label size="small" tone="muted">
                {line}
              </Label>
            </View>
          );
        })}
        {problem !== null && <ProblemNotice problem={problem} />}
        {shown?.mayWrite === false ? (
          <Label tone="muted">{texts.messages.tripMoved}</Label>
        ) : (
          <>
            <Input
              label={texts.messages.write}
              value={text}
              onChangeText={(value) => {
                setText(value);
                // Another text is another message.
                requestId.current = null;
              }}
              maxLength={MOST_MESSAGE_LETTERS}
              multiline
            />
            <Button
              kind="primary"
              title={texts.messages.send}
              busy={isSending}
              disabled={text.trim() === ''}
              onPress={() => void send()}
            />
          </>
        )}
        <Button title={backTitle} onPress={onBack} />
      </ScrollView>
    </View>
  );
}

/** Above the messages, so the driver sees them without scrolling. */
function PinnedMessages({ pins }: { readonly pins: readonly Pin[] }) {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <View style={{ padding: 16, paddingBottom: 0 }}>
      <Notice tone="accent">
        <Label size="small" tone="accent" strong>
          {texts.messages.pinned(pins.length)}
        </Label>
        {isOpen ? (
          <ScrollView style={{ maxHeight: 220 }} contentContainerStyle={{ gap: 10 }}>
            {pins.map(({ id, text }) => (
              <Label key={id}>{text}</Label>
            ))}
          </ScrollView>
        ) : (
          <Label numberOfLines={1}>{pins[0]?.text}</Label>
        )}
        <Button
          kind="quiet"
          title={isOpen ? texts.messages.hidePins : texts.messages.showPins}
          onPress={() => setIsOpen(!isOpen)}
        />
      </Notice>
    </View>
  );
}
