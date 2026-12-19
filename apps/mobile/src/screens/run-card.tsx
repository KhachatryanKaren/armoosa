import type { DriverRun, DriverTrip } from '@armoosa/contracts';
import { isOpenForDriver, startProblem, type InspectionPhase } from '@armoosa/domain';
import { Platform, Pressable, View } from 'react-native';
import { breaksText, formatClock, formatTime } from '../lib/format';
import { useColors } from '../theme';
import { texts } from '../texts';
import { Button, Card, Label } from '../ui';
import { useOdometer } from './odometer-field';

interface RunCardProps {
  readonly run: DriverRun;
  /** The checks that the company wants. */
  readonly phases: readonly InspectionPhase[];
  readonly timezone: string;
  /** False for the runs of the next days. */
  readonly canStart: boolean;
  readonly hasOtherShift: boolean;
  readonly onOpen: (tripId: string) => void;
  readonly onInspect: (phase: InspectionPhase) => void;
  readonly onStart: (odometer: number | null) => void;
  /** Opens the form at the end of the shift. */
  readonly onFinish: () => void;
}

export function RunCard(props: RunCardProps) {
  const { run, phases, timezone, canStart, hasOtherShift } = props;
  const { onOpen, onInspect, onStart, onFinish } = props;
  const { shift, trips, vehicleName, inspected } = run;
  const hasOpenTrips = trips.some(({ status }) => isOpenForDriver(status));
  // After the last trip it is too late for the first check.
  const phase: InspectionPhase = hasOpenTrips || trips.length === 0 ? 'BEFORE' : 'AFTER';
  const breaks = breaksText(run);
  const isOnShift = shift !== null && shift.endedAt === null;
  const problem = startProblem({ ...run, isChecked: inspected.includes('BEFORE') });
  const check = (which: InspectionPhase) =>
    phases.includes(which) &&
    !inspected.includes(which) && (
      <Button
        kind={problem === 'inspection_missing' && !isOnShift ? 'primary' : 'secondary'}
        title={texts.inspection.title[which]}
        onPress={() => onInspect(which)}
      />
    );

  return (
    <Card>
      <View style={{ gap: 2 }}>
        <Label strong size="large">
          {run.name}
        </Label>
        <Label tone="muted">{`${formatClock(run.startTime)} – ${formatClock(run.endTime)}`}</Label>
        {breaks !== null && <Label tone="muted">{texts.runs.breaks(breaks)}</Label>}
        {run.garageName !== null && <Label tone="muted">{texts.runs.garage(run.garageName)}</Label>}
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
          {problem !== null && (
            <Label tone={problem === 'vehicle_unsafe' ? 'danger' : 'muted'}>
              {texts.inspection.startProblem[problem]}
            </Label>
          )}
          {check('BEFORE')}
        </>
      )}
      {shift === null && canStart && vehicleName !== null && !hasOtherShift && problem === null && (
        <>
          <Label size="small" tone="muted">
            {Platform.OS === 'web' ? texts.runs.whyLocationWeb : texts.runs.whyLocation}
          </Label>
          <StartShift onStart={onStart} />
        </>
      )}
      {isOnShift && check(phase)}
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
        <Button kind="primary" title={texts.runs.finish} onPress={onFinish} />
      )}
    </Card>
  );
}

/** The start needs no signature, so it stays on the card. */
function StartShift({ onStart }: Pick<RunCardProps, 'onStart'>) {
  const { read, field } = useOdometer({ least: null, last: null });
  return (
    <View style={{ gap: 12 }}>
      {field}
      <Button
        kind="primary"
        title={texts.runs.start}
        onPress={() => {
          const odometer = read();
          if (odometer !== undefined) onStart(odometer);
        }}
      />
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
