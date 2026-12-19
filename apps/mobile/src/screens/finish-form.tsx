import { useRef, useState, type ComponentRef } from 'react';
import { ScrollView } from 'react-native';
import { texts } from '../texts';
import { Button, Label } from '../ui';
import { toPath, type Line } from '../work/drawing';
import type { KnownReadings } from '../work/odometer';
import { DrawingField } from './drawing-field';
import { useOdometer } from './odometer-field';

interface FinishFormProps {
  readonly known: KnownReadings;
  readonly onBack: () => void;
  readonly onSave: (odometer: number | null, signature: string | null) => void;
}

/** The end of the shift. The driver signs for the log of the trips, as payers ask for it. */
export function FinishForm({ known, onBack, onSave }: FinishFormProps) {
  const [lines, setLines] = useState<readonly Line[]>([]);
  const [isDrawing, setIsDrawing] = useState(false);
  const page = useRef<ComponentRef<typeof ScrollView>>(null);
  const { read, field } = useOdometer(known);

  const save = (signature: string | null) => {
    const odometer = read();
    if (odometer === undefined) {
      // The problem is shown at the top, far above the button.
      page.current?.scrollTo({ y: 0 });
    } else {
      onSave(odometer, signature);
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
        {texts.runs.finish}
      </Label>
      {field}
      <Label>{texts.finish.statement}</Label>
      <DrawingField lines={lines} onChange={setLines} onDrawing={setIsDrawing} />
      <Button
        kind="primary"
        title={texts.finish.save}
        disabled={lines.length === 0}
        onPress={() => save(toPath(lines))}
      />
      <Button title={texts.finish.skip} onPress={() => save(null)} />
      <Button kind="quiet" title={texts.back} onPress={onBack} />
    </ScrollView>
  );
}
