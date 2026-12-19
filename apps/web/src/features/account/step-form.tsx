import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { Button } from '@/components/button';
import { Notice } from '@/components/feedback';
import { namesFields } from '@/lib/api-client';
import { useErrorText } from '@/lib/use-error-text';

interface StepFormProps {
  readonly text?: string;
  readonly error: unknown;
  readonly busy: boolean;
  readonly submit: string;
  readonly danger?: boolean;
  /** Missing when the form is the whole page. */
  readonly onCancel?: () => void;
  readonly onSubmit: () => void;
  readonly children: ReactNode;
}

/** One small form on the login page, with a way back. */
export function StepForm({
  text,
  error,
  busy,
  submit,
  danger = false,
  onCancel,
  onSubmit,
  children,
}: StepFormProps) {
  const t = useTranslations('twoStep');
  const errorText = useErrorText();
  return (
    <form
      method="post"
      noValidate
      className="flex max-w-sm flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      {text !== undefined && <p className="text-muted">{text}</p>}
      {error !== null && !namesFields(error) && <Notice tone="danger">{errorText(error)}</Notice>}
      {children}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant={danger ? 'danger' : 'primary'} busy={busy}>
          {submit}
        </Button>
        {onCancel !== undefined && <Button onClick={onCancel}>{t('cancel')}</Button>}
      </div>
    </form>
  );
}
