import { MOST_MESSAGE_LETTERS, type ChatTextInput } from '@armoosa/contracts';
import { useMutation } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useId, useRef, useState } from 'react';
import { Button } from '@/components/button';
import { Notice } from '@/components/feedback';
import { Textarea } from '@/components/field';
import { useErrorText } from '@/lib/use-error-text';

interface MessageFormProps {
  /** The text of the button. */
  readonly action: string;
  readonly disabled?: boolean;
  readonly onSend: (message: ChatTextInput) => Promise<void>;
}

export function MessageForm({ action, disabled = false, onSend }: MessageFormProps) {
  const t = useTranslations('messages');
  const errorText = useErrorText();
  const id = useId();
  const [text, setText] = useState('');
  const send = useMutation({ mutationFn: onSend });
  /** Stays the same for the same message, so a lost answer never doubles it. */
  const requestId = useRef<string | null>(null);
  const mayNotSend = text.trim() === '' || disabled || send.isPending;

  const submit = () => {
    if (mayNotSend) {
      return;
    }
    requestId.current ??= crypto.randomUUID();
    send.mutate(
      { requestId: requestId.current, text },
      {
        onSuccess: () => {
          requestId.current = null;
          setText('');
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
          {action}
        </Button>
      </div>
    </form>
  );
}
