import type { DriverWork } from '@armoosa/contracts';
import { useState } from 'react';
import { ScrollView } from 'react-native';
import { texts } from '../texts';
import { Button, Choice, Input, Label, Notice } from '../ui';

interface NoShowFormProps {
  readonly reasons: DriverWork['noShowReasons'];
  readonly waited: number;
  readonly mustWait: number;
  readonly hasCalled: boolean;
  readonly phone: string | null;
  readonly busy: boolean;
  readonly onCall: (phone: string) => void;
  readonly onBack: () => void;
  readonly onSave: (reasonId: string, note: string | null) => void;
}

/** Warns about missing proof, but the driver decides. The office checks the price. */
export function NoShowForm(props: NoShowFormProps) {
  const { reasons, waited, mustWait, hasCalled, phone, busy, onCall, onBack, onSave } = props;
  const [reasonId, setReasonId] = useState<string | null>(null);
  const [note, setNote] = useState('');

  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ padding: 16, gap: 16 }}
    >
      <Label size="title" strong accessibilityRole="header">
        {texts.noShow.title}
      </Label>
      <Notice tone={waited < mustWait ? 'warning' : 'accent'}>
        {waited < mustWait
          ? `${texts.trip.waited(waited)}. ${texts.noShow.tooEarly(mustWait)}`
          : texts.trip.waited(waited)}
      </Notice>
      {phone !== null && !hasCalled && (
        <Notice tone="warning">
          <Label tone="warning">{texts.noShow.notCalled}</Label>
          <Button title={texts.trip.call} onPress={() => onCall(phone)} />
        </Notice>
      )}
      <Choice
        label={texts.noShow.reason}
        options={reasons.map(({ id, label }) => ({ value: id, label }))}
        value={reasonId}
        onChange={setReasonId}
      />
      <Input label={texts.noShow.note} value={note} onChangeText={setNote} maxLength={300} />
      <Button
        kind="primary"
        title={texts.noShow.save}
        busy={busy}
        disabled={reasonId === null}
        onPress={() => reasonId !== null && onSave(reasonId, note.trim() === '' ? null : note)}
      />
      <Button title={texts.back} disabled={busy} onPress={onBack} />
    </ScrollView>
  );
}
