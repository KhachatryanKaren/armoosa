import { MOST_MESSAGE_LETTERS } from '@armoosa/contracts';
import { useTranslations } from 'next-intl';
import { useId, useRef, useState } from 'react';
import { Button } from '@/components/button';
import { Notice } from '@/components/feedback';
import { Textarea } from '@/components/field';
import { useErrorText } from '@/lib/use-error-text';
import { useSendMessage } from './queries';

interface MessageFormProps {
  readonly driverIds: readonly string[];
  readonly onSent?: () => void;
}

/** Writes one text to one or several drivers. */
export function MessageForm({ driverIds, onSent }: MessageFormProps) {
  const t = useTranslations('messages');
  const errorText = useErrorText();
  const id = useId();
  const [text, setText] = useState('');
  const send = useSendMessage();
  /** Stays the same for the same message, so a lost answer never doubles it. */
  const requestId = useRef<string | null>(null);
  const mayNotSend = text.trim() === '' || driverIds.length === 0 || send.isPending;

  const submit = () => {
    if (mayNotSend) {
      return;
    }
    requestId.current ??= crypto.randomUUID();
    send.mutate(
      { requestId: requestId.current, driverIds: [...driverIds], text },
      {
        onSuccess: () => {
          requestId.current = null;
          setText('');
          onSent?.();
        },
      },
    );
  };

  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      {send.isError && <Notice tone="danger">{errorText(send.error)}</Notice>}
      <label htmlFor={id} className="sr-only">
        {t('write')}
      </label>
      <Textarea
        id={id}
        rows={2}
        value={text}
        maxLength={MOST_MESSAGE_LETTERS}
        placeholder={t('write')}
        // Two requests at once could save another text under the same id.
        readOnly={send.isPending}
        onChange={({ target }) => {
          setText(target.value);
          requestId.current = null;
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
            event.preventDefault();
            submit();
          }
        }}
      />
      <div className="flex items-center justify-between gap-3">
        <p className="text-muted text-xs max-sm:invisible">{t('keys')}</p>
        <Button type="submit" variant="primary" busy={send.isPending} disabled={mayNotSend}>
          {driverIds.length > 1 ? t('sendMany', { count: driverIds.length }) : t('send')}
        </Button>
      </div>
    </form>
  );
}
