import { useState } from 'react';
import { Button } from './button';
import { Field, Input } from './field';

interface ReasonFormProps {
  readonly label: string;
  readonly action: string;
  readonly placeholder: string;
  readonly closeLabel: string;
  readonly busy: boolean;
  readonly onClose: () => void;
  readonly onSave: (reason: string) => void;
}

/** Asks why something was wrong before it is taken back. */
export function ReasonForm({
  label,
  action,
  placeholder,
  closeLabel,
  busy,
  onClose,
  onSave,
}: ReasonFormProps) {
  const [reason, setReason] = useState('');
  return (
    <form
      className="flex flex-wrap items-end justify-end gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        onSave(reason);
      }}
    >
      <Field id="reason" label={label} required className="min-w-60 flex-1">
        <Input
          id="reason"
          autoFocus
          maxLength={300}
          placeholder={placeholder}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
        />
      </Field>
      <Button onClick={onClose}>{closeLabel}</Button>
      <Button type="submit" variant="danger" busy={busy} disabled={reason.trim() === ''}>
        {action}
      </Button>
    </form>
  );
}
