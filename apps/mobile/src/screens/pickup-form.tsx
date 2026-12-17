import { ScrollView } from 'react-native';
import { texts } from '../texts';
import { Button, Label } from '../ui';
import type { KnownReadings } from '../work/odometer';
import { useOdometer } from './odometer-field';

interface PickupFormProps {
  readonly passengerName: string;
  readonly known: KnownReadings;
  readonly busy: boolean;
  readonly onBack: () => void;
  readonly onSave: (odometer: number | null) => void;
}

/** Asked while the vehicle stands at the pickup, so nobody reads it while driving. */
export function PickupForm({ passengerName, known, busy, onBack, onSave }: PickupFormProps) {
  const { read, field } = useOdometer(known);
  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ padding: 16, gap: 16 }}
    >
      <Label size="title" strong accessibilityRole="header">
        {texts.odometer.pickupTitle}
      </Label>
      <Label tone="muted">{passengerName}</Label>
      {field}
      <Button
        kind="primary"
        title={texts.steps.ON_BOARD}
        busy={busy}
        onPress={() => {
          const odometer = read();
          if (odometer !== undefined) onSave(odometer);
        }}
      />
      <Button kind="quiet" title={texts.back} disabled={busy} onPress={onBack} />
    </ScrollView>
  );
}
