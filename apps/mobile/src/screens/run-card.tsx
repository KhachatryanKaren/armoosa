import type { DriverRun, DriverTrip } from '@armoosa/contracts';
import { isOpenForDriver, type InspectionPhase } from '@armoosa/domain';
import { useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import { formatClock, formatTime } from '../lib/format';
import { useColors } from '../theme';
import { texts } from '../texts';
import { Button, Card, Input, Label } from '../ui';

interface RunCardProps {
  readonly run: DriverRun;
  readonly timezone: string;
  /** False for the runs of the next days. */
  readonly canStart: boolean;
  readonly hasOtherShift: boolean;
  readonly onOpen: (tripId: string) => void;
  readonly onInspect: (phase: InspectionPhase) => void;
  readonly onShift: (kind: 'start' | 'finish', odometer: number | null) => void;
}

export function RunCard(props: RunCardProps) {
  const { run, timezone, canStart, hasOtherShift, onOpen, onInspect, onShift } = props;
  const { shift, trips, vehicleName } = run;
  const hasOpenTrips = trips.some(({ status }) => isOpenForDriver(status));
  // After the last trip it is too late for the first check.
  const phase: InspectionPhase = hasOpenTrips || trips.length === 0 ? 'BEFORE' : 'AFTER';
  const isOnShift = shift !== null && shift.endedAt === null;

  return (
    <Card>
      <View style={{ gap: 2 }}>
        <Label strong size="large">
          {run.name}
        </Label>
        <Label tone="muted">{`${formatClock(run.startTime)} – ${formatClock(run.endTime)}`}</Label>
        <Label tone={vehicleName === null ? 'warning' : 'muted'}>
          {vehicleName ?? texts.runs.noVehicle}
        </Label>
        {run.notes !== null && <Label>{run.notes}</Label>}
        {shift !== null && (
          <Label tone="accent" strong>
            {shift.endedAt === null
              ? texts.runs.onShift(formatTime(shift.startedAt, timezone))
              : texts.runs.finished}
          </Label>
        )}
      </View>
      {shift === null && canStart && vehicleName === null && (
        <Label tone="warning">{texts.runs.noVehicleStart}</Label>
      )}
      {shift === null && canStart && vehicleName !== null && hasOtherShift && (
        <Label tone="muted">{texts.runs.otherShift}</Label>
      )}
      {shift === null && canStart && vehicleName !== null && !hasOtherShift && (
        <>
          <Label size="small" tone="muted">
            {Platform.OS === 'web' ? texts.runs.whyLocationWeb : texts.runs.whyLocation}
          </Label>
          <ShiftStep kind="start" least={0} onShift={onShift} />
        </>
      )}
      {isOnShift && !shift.inspected.includes(phase) && (
        <Button title={texts.inspection.title[phase]} onPress={() => onInspect(phase)} />
      )}
      {trips.length === 0 && <Label tone="muted">{texts.runs.noTrips}</Label>}
      {trips.map((trip) => (
        <TripRow key={trip.id} trip={trip} timezone={timezone} onOpen={onOpen} />
      ))}
      {isOnShift && hasOpenTrips && (
        <Label size="small" tone="muted">
          {texts.runs.tripsOpen}
        </Label>
      )}
      {isOnShift && !hasOpenTrips && (
        <ShiftStep kind="finish" least={shift.startOdometer ?? 0} onShift={onShift} />
      )}
    </Card>
  );
}

interface ShiftStepProps {
  readonly kind: 'start' | 'finish';
  /** The odometer cannot go back. */
  readonly least: number;
  readonly onShift: RunCardProps['onShift'];
}

function ShiftStep({ kind, least, onShift }: ShiftStepProps) {
  const [odometer, setOdometer] = useState('');
  const [problem, setProblem] = useState<string | null>(null);

  const submit = () => {
    const text = odometer.trim();
    if (!/^\d{0,7}$/.test(text) || Number(text) > 2_000_000) {
      setProblem(texts.runs.odometerWrong);
    } else if (text !== '' && Number(text) < least) {
      setProblem(texts.runs.odometerTooLow(least));
    } else {
      onShift(kind, text === '' ? null : Number(text));
    }
  };

  return (
    <View style={{ gap: 12 }}>
      <Input
        label={texts.runs.odometer}
        value={odometer}
        onChangeText={setOdometer}
        keyboardType="number-pad"
        maxLength={7}
        error={problem}
      />
      <Button kind="primary" title={texts.runs[kind]} onPress={submit} />
    </View>
  );
}

interface TripRowProps {
  readonly trip: DriverTrip;
  readonly timezone: string;
  readonly onOpen: (tripId: string) => void;
}

function TripRow({ trip, timezone, onOpen }: TripRowProps) {
  const colors = useColors();
  const { id, status, pickupAt, passengerName, pickup, dropoff } = trip;
  const isActive = isOpenForDriver(status) && status !== 'ASSIGNED';
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => onOpen(id)}
      style={({ pressed }) => ({
        borderTopWidth: 1,
        borderColor: colors.line,
        paddingTop: 12,
        gap: 2,
        opacity: pressed ? 0.6 : isOpenForDriver(status) ? 1 : 0.6,
      })}
    >
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <Label strong style={{ flex: 1 }}>
          {passengerName}
        </Label>
        <Label size="small" tone={isActive ? 'accent' : 'muted'} strong={isActive}>
          {texts.status[status]}
        </Label>
      </View>
      <Label tone="muted">
        {pickupAt === null ? texts.trip.waits : formatTime(pickupAt, timezone)}
      </Label>
      <Label size="small" tone="muted">
        {`${pickup.label ?? pickup.address} → ${dropoff.label ?? dropoff.address}`}
      </Label>
    </Pressable>
  );
}
