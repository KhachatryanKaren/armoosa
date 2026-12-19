import type { Signature } from '@armoosa/contracts';
import { SIGNERS, type Signer } from '@armoosa/domain';
import { useRef, useState, type ComponentRef } from 'react';
import { ScrollView } from 'react-native';
import { texts } from '../texts';
import { Button, Choice, Input, Label } from '../ui';
import { toPath, type Line } from '../work/drawing';
import type { KnownReadings } from '../work/odometer';
import { DrawingField } from './drawing-field';
import { useOdometer } from './odometer-field';

export interface TripEnd {
  readonly signature: Signature | null;
  readonly unsignedReason: string | null;
  readonly odometer: number | null;
}

interface SignatureFormProps {
  readonly passengerName: string;
  /** `null` when the company does not ask for the odometer. */
  readonly known: KnownReadings | null;
  readonly busy: boolean;
  readonly onBack: () => void;
  readonly onSave: (end: TripEnd) => void;
}

const UNSIGNED = ['UNABLE', 'REFUSED', 'OTHER'] as const;
type Unsigned = (typeof UNSIGNED)[number];

export function SignatureForm({ passengerName, known, busy, onBack, onSave }: SignatureFormProps) {
  const [signer, setSigner] = useState<Signer>('PASSENGER');
  const [name, setName] = useState(passengerName);
  const [lines, setLines] = useState<readonly Line[]>([]);
  const [isDrawing, setIsDrawing] = useState(false);
  const [isUnsigned, setIsUnsigned] = useState(false);
  const [why, setWhy] = useState<Unsigned | null>(null);
  const [details, setDetails] = useState('');
  const { read, field } = useOdometer(known ?? { least: null, last: null });
  const page = useRef<ComponentRef<typeof ScrollView>>(null);
  const hasName = name.trim() !== '';

  const choose = (next: Signer) => {
    setSigner(next);
    setName(next === 'PASSENGER' ? passengerName : '');
  };
  const save = (signature: Signature | null, unsignedReason: string | null) => {
    const odometer = known === null ? null : read();
    if (odometer === undefined) {
      // The problem is shown at the top, far above the button.
      page.current?.scrollTo({ y: 0 });
    } else {
      onSave({ signature, unsignedReason, odometer });
    }
  };

  return (
    <ScrollView
      ref={page}
      // Otherwise the page would move under the finger.
      scrollEnabled={!isDrawing}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ padding: 16, gap: 16 }}
    >
      <Label size="title" strong accessibilityRole="header">
        {isUnsigned ? texts.unsigned.title : texts.signature.title}
      </Label>
      {known !== null && field}
      {isUnsigned ? (
        <>
          <Label tone="muted">{texts.unsigned.text}</Label>
          <Choice
            label={texts.unsigned.reason}
            options={UNSIGNED.map((value) => ({ value, label: texts.unsigned.reasons[value] }))}
            value={why}
            onChange={setWhy}
          />
          <Input
            label={why === 'REFUSED' ? texts.noShow.note : texts.unsigned.details}
            value={details}
            onChangeText={setDetails}
            maxLength={200}
          />
          <Button
            kind="primary"
            title={texts.unsigned.save}
            busy={busy}
            disabled={why === null || (why !== 'REFUSED' && details.trim() === '')}
            onPress={() =>
              why !== null &&
              save(null, [texts.unsigned.reasons[why], details.trim()].filter(Boolean).join(': '))
            }
          />
          <Button
            kind="quiet"
            title={texts.back}
            disabled={busy}
            onPress={() => setIsUnsigned(false)}
          />
        </>
      ) : (
        <>
          <Choice
            label={texts.signature.who}
            options={SIGNERS.map((value) => ({ value, label: texts.signature.signers[value] }))}
            value={signer}
            onChange={choose}
          />
          <Input
            label={texts.signature.name}
            value={name}
            onChangeText={setName}
            maxLength={120}
            error={hasName || lines.length === 0 ? null : texts.signature.nameMissing}
          />
          <DrawingField lines={lines} onChange={setLines} onDrawing={setIsDrawing} />
          <Button
            kind="primary"
            title={texts.signature.save}
            busy={busy}
            disabled={!hasName || lines.length === 0}
            onPress={() => save({ signer, name: name.trim(), drawing: toPath(lines) }, null)}
          />
          <Button
            title={texts.signature.skip}
            disabled={busy}
            onPress={() => setIsUnsigned(true)}
          />
          <Button kind="quiet" title={texts.back} disabled={busy} onPress={onBack} />
        </>
      )}
    </ScrollView>
  );
}
