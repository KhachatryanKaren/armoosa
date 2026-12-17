import { conversationSchema, MOST_MESSAGE_LETTERS, type Conversation } from '@armoosa/contracts';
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
  readonly onRead: () => void;
  readonly onBack: () => void;
}

/** The messages with the office. They need internet, so nothing is saved on the phone. */
export function MessagesScreen({
  account,
  timezone,
  version,
  onRead,
  onBack,
}: MessagesScreenProps) {
  const colors = useColors();
  const path = `companies/${account.companyId}/driver/messages`;
  const [conversation, setConversation] = useState<Conversation | null>(null);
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
      const found = await api.get(path, conversationSchema);
      if (isOld) {
        return;
      }
      setConversation(found);
      setProblem(null);
      const last = found.messages.findLast(({ byDriver }) => !byDriver);
      if (last?.readAt === null) {
        await api.send(`${path}/read`, { lastId: last.id });
        onRead();
      }
    };
    read().catch((error: unknown) => {
      if (!isOld) {
        setProblem(error instanceof RefusedError ? error.code : 'unreachable');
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
      await api.send(path, { requestId: requestId.current, text });
      requestId.current = null;
      setText('');
      setProblem(null);
      setSentCount((count) => count + 1);
    } catch (error) {
      setProblem(error instanceof RefusedError ? error.code : 'unreachable');
    }
    setIsSending(false);
  };

  return (
    <ScrollView
      ref={list}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 40 }}
      onContentSizeChange={() => list.current?.scrollToEnd({ animated: false })}
    >
      <Label size="title" strong accessibilityRole="header">
        {texts.messages.title}
      </Label>
      {conversation === null && problem === null && <ActivityIndicator color={colors.accent} />}
      {conversation?.messages.length === 0 && <Label tone="muted">{texts.messages.none}</Label>}
      {conversation?.messages.map((message) => (
        <View
          key={message.id}
          style={{
            alignSelf: message.byDriver ? 'flex-end' : 'flex-start',
            maxWidth: '88%',
            paddingHorizontal: 14,
            paddingVertical: 10,
            gap: 4,
            borderRadius: 14,
            borderWidth: 1,
            borderColor: message.byDriver ? colors.accentSoft : colors.line,
            backgroundColor: message.byDriver ? colors.accentSoft : colors.surface,
          }}
        >
          <Label>{message.text}</Label>
          <Label size="small" tone="muted">
            {[
              message.byDriver ? null : message.authorName,
              formatMoment(message.sentAt, timezone),
              message.byDriver && message.readAt !== null ? texts.messages.seen : null,
            ]
              .filter((part) => part !== null)
              .join(', ')}
          </Label>
        </View>
      ))}
      {problem !== null && (
        <Notice tone="danger">
          {problem === 'unreachable' ? texts.messages.offline : errorText(problem)}
        </Notice>
      )}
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
      <Button title={texts.back} onPress={onBack} />
    </ScrollView>
  );
}
