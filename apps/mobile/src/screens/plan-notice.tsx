import type { DriverTrip } from '@armoosa/contracts';
import { ScrollView, View } from 'react-native';
import { breaksText, formatClock, formatTime } from '../lib/format';
import { texts } from '../texts';
import { Button, Label, Notice } from '../ui';
import type { PlanChange, RunField, TripField } from '../work/plan-changes';

interface PlanNoticeProps {
  readonly changes: readonly PlanChange[];
  readonly timezone: string;
  readonly onRead: () => void;
}

/**
 * Stays above the screen until the driver confirms it, because a plan that changes silently is
 * easy to miss. It names passengers, so it must not be seen while another person signs.
 */
export function PlanNotice({ changes, timezone, onRead }: PlanNoticeProps) {
  if (changes.length === 0) {
    return null;
  }
  return (
    <View style={{ padding: 16, paddingBottom: 0 }}>
      <Notice tone="warning">
        <Label tone="warning" size="small">
          {texts.plan.title}
        </Label>
        {/* Many changes must not hide the trips and the button. */}
        <ScrollView style={{ maxHeight: 220 }} contentContainerStyle={{ gap: 10 }}>
          {changes.map((change) => (
            <Change key={keyOf(change)} lines={linesOf(change, timezone)} />
          ))}
        </ScrollView>
        <Button title={texts.sync.read} onPress={onRead} />
      </Notice>
    </View>
  );
}

const keyOf = (change: PlanChange) =>
  `${change.kind}:${'run' in change ? change.run.id : change.trip.id}`;

function Change({ lines: [title, ...details] }: { readonly lines: readonly string[] }) {
  return (
    <View>
      <Label tone="warning" strong>
        {title}
      </Label>
      {details.map((line) => (
        <Label key={line} tone="warning">
          {line}
        </Label>
      ))}
    </View>
  );
}

const placeText = ({ label, address }: DriverTrip['pickup']) =>
  label === null ? address : `${label}, ${address}`;

function linesOf(change: PlanChange, timezone: string): string[] {
  if ('run' in change) {
    const { run } = change;
    const time = `${formatClock(run.startTime)} – ${formatClock(run.endTime)}`;
    if (change.kind !== 'run-changed') {
      return [texts.plan[change.kind](run.name), time];
    }
    const lines: Record<RunField, string> = {
      time: texts.plan.newTime(time),
      breaks: texts.plan.newBreaks(breaksText(run)),
      garage: texts.plan.newGarage(run.garageName),
      vehicle: texts.plan.newVehicle(run.vehicleName ?? texts.runs.noVehicle),
      notes: run.notes ?? texts.plan.noNotes,
    };
    return [run.name, ...change.fields.map((field) => lines[field])];
  }

  const { trip } = change;
  const pickupTime = ({ pickupAt, pickupUntil }: DriverTrip) =>
    pickupAt === null
      ? texts.trip.waits
      : [pickupAt, pickupUntil]
          .filter((moment) => moment !== null)
          .map((moment) => formatTime(moment, timezone))
          .join(' – ');
  if (change.kind !== 'trip-changed') {
    return [texts.plan[change.kind](trip.passengerName), pickupTime(trip)];
  }
  const { appointmentAt } = trip;
  const lines: Record<TripField, string> = {
    passenger: texts.plan.otherPassenger(change.before.passengerName),
    time: texts.plan.newPickupTime(pickupTime(trip), pickupTime(change.before)),
    pickup: texts.plan.newPickup(placeText(trip.pickup)),
    stops: texts.plan.newStops(trip.stops.length),
    appointment:
      appointmentAt === null
        ? texts.plan.noAppointment
        : texts.plan.newAppointment(formatTime(appointmentAt, timezone)),
    dropoff: texts.plan.newDropoff(placeText(trip.dropoff)),
    service: texts.plan.newService,
    notes: texts.plan.newNotes,
    phone: texts.plan.newPhone,
  };
  return [trip.passengerName, ...change.fields.map((field) => lines[field])];
}
