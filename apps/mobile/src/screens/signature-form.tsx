import type { Signature } from '@armoosa/contracts';
import { SIGNATURE_SIZE, SIGNERS, type Signer } from '@armoosa/domain';
import { useRef, useState } from 'react';
import { ScrollView, View, type GestureResponderEvent } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useColors } from '../theme';
import { texts } from '../texts';
import { Button, Choice, Input, Label } from '../ui';
import { MOST_POINTS, toPath, toPoint, type Line } from '../work/drawing';

interface SignatureFormProps {
  readonly passengerName: string;
  readonly busy: boolean;
  readonly onBack: () => void;
  readonly onSave: (signature: Signature | null) => void;
}

export function SignatureForm({ passengerName, busy, onBack, onSave }: SignatureFormProps) {
  const [signer, setSigner] = useState<Signer>('PASSENGER');
  const [name, setName] = useState(passengerName);
  const [lines, setLines] = useState<readonly Line[]>([]);
  const [isDrawing, setIsDrawing] = useState(false);
  const hasName = name.trim() !== '';

  const choose = (next: Signer) => {
    setSigner(next);
    setName(next === 'PASSENGER' ? passengerName : '');
  };

  return (
    <ScrollView
      // Otherwise the page would move under the finger.
      scrollEnabled={!isDrawing}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ padding: 16, gap: 16 }}
    >
      <Label size="title" strong accessibilityRole="header">
        {texts.signature.title}
      </Label>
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
        onPress={() => onSave({ signer, name: name.trim(), drawing: toPath(lines) })}
      />
      <Button title={texts.signature.skip} disabled={busy} onPress={() => onSave(null)} />
      <Button kind="quiet" title={texts.back} disabled={busy} onPress={onBack} />
    </ScrollView>
  );
}

interface DrawingFieldProps {
  readonly lines: readonly Line[];
  readonly onChange: (change: (lines: readonly Line[]) => readonly Line[]) => void;
  readonly onDrawing: (isDrawing: boolean) => void;
}

function DrawingField({ lines, onChange, onDrawing }: DrawingFieldProps) {
  const colors = useColors();
  const width = useRef(1);

  const pointOf = ({ nativeEvent }: GestureResponderEvent) =>
    toPoint(nativeEvent.locationX, nativeEvent.locationY, width.current);
  const isFull = (all: readonly Line[]) =>
    all.reduce((count, line) => count + line.length, 0) >= MOST_POINTS;

  return (
    <View style={{ gap: 6 }}>
      <Label size="small" strong>
        {texts.signature.draw}
      </Label>
      <View
        accessibilityLabel={texts.signature.draw}
        onLayout={({ nativeEvent }) => {
          width.current = nativeEvent.layout.width;
        }}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderTerminationRequest={() => false}
        onResponderGrant={(event) => {
          const point = pointOf(event);
          onDrawing(true);
          onChange((all) => (isFull(all) ? all : [...all, [point]]));
        }}
        onResponderMove={(event) => {
          const point = pointOf(event);
          onChange((all) =>
            isFull(all) ? all : [...all.slice(0, -1), [...(all.at(-1) ?? []), point]],
          );
        }}
        onResponderRelease={() => onDrawing(false)}
        onResponderTerminate={() => onDrawing(false)}
        style={{
          aspectRatio: SIGNATURE_SIZE.width / SIGNATURE_SIZE.height,
          borderRadius: 12,
          borderWidth: 1,
          borderColor: colors.line,
          backgroundColor: colors.surface,
          overflow: 'hidden',
        }}
      >
        {/* The finger must hit the field and not a line, or the place would be measured wrong. */}
        <View pointerEvents="none" style={{ flex: 1 }}>
          <Svg
            width="100%"
            height="100%"
            viewBox={`0 0 ${SIGNATURE_SIZE.width} ${SIGNATURE_SIZE.height}`}
          >
            <Path
              d={toPath(lines)}
              fill="none"
              stroke={colors.ink}
              strokeWidth={7}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </Svg>
        </View>
      </View>
      <Button
        kind="quiet"
        title={texts.signature.clear}
        disabled={lines.length === 0}
        onPress={() => onChange(() => [])}
      />
    </View>
  );
}
