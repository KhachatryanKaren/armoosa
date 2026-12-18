import type { DriverTrip, DriverWork } from '@armoosa/contracts';
import { driverSteps, isFinished, type DriverStep } from '@armoosa/domain';
import { useEffect, useState, type ReactNode } from 'react';
import { Linking, Platform, ScrollView, View } from 'react-native';
import { formatTime } from '../lib/format';
import { findLocation } from '../lib/location';
import { texts } from '../texts';
import { Button, Card, Label, Notice } from '../ui';
import type { StepAction } from '../work/actions';
import type { KnownReadings } from '../work/odometer';
import { NoShowForm } from './no-show-form';
import { PickupForm } from './pickup-form';
import { SignatureForm } from './signature-form';

type NewStep = Omit<StepAction, 'id' | 'kind' | 'runId' | 'tripId'>;

interface TripScreenProps {
  readonly trip: DriverTrip;
  readonly isOnShift: boolean;
  readonly work: DriverWork;
  readonly known: KnownReadings;
  /** What the office changed, shown above the trip and never above the signature. */
  readonly notice: ReactNode;
  /** The next trip of the run that is not finished. */
  readonly following: DriverTrip | null;
  readonly onOpen: (tripId: string) => void;
  readonly onBack: () => void;
  readonly onMessage: () => void;
  readonly onStep: (step: NewStep) => void;
}

/** The maps app of the phone. It gets only the address, never the passenger. */
function openMaps(address: string): void {
  const place = encodeURIComponent(address);
  void Linking.openURL(
    Platform.select({
      ios: `maps:?daddr=${place}`,
      android: `geo:0,0?q=${place}`,
      default: `https://www.google.com/maps/dir/?api=1&destination=${place}`,
    }),
  ).catch(() => undefined);
}

export function TripScreen({
  trip,
  isOnShift,
  work,
  known,
  notice,
  following,
  onOpen,
  onBack,
  onMessage,
  onStep,
}: TripScreenProps) {
  const { timezone, noShowWaitMinutes, noShowReasons, asksOdometer } = work;
  const [saving, setSaving] = useState<DriverStep | null>(null);
  const [form, setForm] = useState<'no-show' | 'pickup' | 'signature' | null>(null);
  const [calledAt, setCalledAt] = useState<number | null>(null);
  const waited = useMinutesSince(trip.status === 'ARRIVED' ? trip.arrivedAt : null);
  const time = (moment: string) => formatTime(moment, timezone);

  const save = async (to: DriverStep, more: Partial<NewStep> = {}) => {
    const at = Date.now();
    setSaving(to);
    const location = await findLocation();
    onStep({
      from: trip.status,
      to,
      at,
      noShowReasonId: null,
      note: null,
      calledAt: null,
      signature: null,
      unsignedReason: null,
      odometer: null,
      ...more,
      location,
    });
    setSaving(null);
    setForm(null);
  };
  const call = (phone: string) => {
    setCalledAt(Date.now());
    void Linking.openURL(`tel:${phone.replace(/[^\d+]/g, '')}`).catch(() => undefined);
  };

  if (form === 'no-show') {
    return (
      <NoShowForm
        reasons={noShowReasons}
        waited={waited ?? 0}
        mustWait={noShowWaitMinutes}
        hasCalled={calledAt !== null}
        phone={trip.passengerPhone}
        busy={saving !== null}
        onCall={call}
        onBack={() => setForm(null)}
        onSave={(noShowReasonId, note) => void save('NO_SHOW', { noShowReasonId, note, calledAt })}
      />
    );
  }
  if (form === 'pickup') {
    return (
      <PickupForm
        passengerName={trip.passengerName}
        known={known}
        busy={saving !== null}
        onBack={() => setForm(null)}
        onSave={(odometer) => void save('ON_BOARD', { odometer })}
      />
    );
  }
  if (form === 'signature') {
    return (
      <SignatureForm
        passengerName={trip.passengerName}
        known={asksOdometer ? known : null}
        busy={saving !== null}
        onBack={() => setForm(null)}
        onSave={(end) => void save('COMPLETED', end)}
      />
    );
  }

  const choose = (to: DriverStep) => {
    if (to === 'NO_SHOW') {
      setForm('no-show');
    } else if (to === 'ON_BOARD' && asksOdometer) {
      setForm('pickup');
    } else if (to === 'COMPLETED') {
      setForm('signature');
    } else {
      void save(to);
    }
  };
  const [next, ...others] = isOnShift ? driverSteps(trip.status) : [];
  const { passengerPhone, pickupAt, pickupUntil, appointmentAt } = trip;
  const companions = trip.escorts + trip.careAttendants;

  return (
    <View style={{ flex: 1 }}>
      {notice}
      <ScrollView contentContainerStyle={{ padding: 16, gap: 14 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Button kind="quiet" title={`‹ ${texts.back}`} onPress={onBack} />
          <Label tone="muted">{texts.trip.number(trip.number)}</Label>
        </View>
        <View>
          <Label size="title" strong accessibilityRole="header">
            {trip.passengerName}
          </Label>
          <Label tone="accent" strong>
            {texts.status[trip.status]}
          </Label>
        </View>
        {trip.passengerAlert !== null && <Notice tone="warning">{trip.passengerAlert}</Notice>}
        {waited !== null && <Notice tone="accent">{texts.trip.waited(waited)}</Notice>}
        <Card>
          <Row label={texts.trip.pickup}>
            <Label strong>
              {pickupAt === null
                ? texts.trip.waits
                : pickupUntil === null
                  ? time(pickupAt)
                  : `${time(pickupAt)} – ${time(pickupUntil)}`}
            </Label>
            <Place place={trip.pickup} />
          </Row>
          {trip.stops.map((stop, index) => (
            <Row key={index} label={texts.trip.stop(index + 1)}>
              <Place place={stop} />
            </Row>
          ))}
          <Row label={texts.trip.dropoff}>
            {appointmentAt !== null && (
              <Label strong>{`${texts.trip.appointment} ${time(appointmentAt)}`}</Label>
            )}
            <Place place={trip.dropoff} />
          </Row>
        </Card>
        <Card>
          <Row label={texts.trip.service}>
            <Label>
              {companions === 0
                ? trip.levelOfService
                : `${trip.levelOfService}, ${texts.trip.companions(companions)}`}
            </Label>
          </Row>
          {trip.notes !== null && (
            <Row label={texts.trip.notes}>
              <Label>{trip.notes}</Label>
            </Row>
          )}
          {passengerPhone !== null && (
            <Button title={texts.trip.call} onPress={() => call(passengerPhone)} />
          )}
          <Button title={texts.messages.aboutTrip} onPress={onMessage} />
        </Card>
      </ScrollView>
      <View style={{ padding: 16, gap: 10 }}>
        {!isOnShift && next === undefined && driverSteps(trip.status).length > 0 && (
          <Label tone="muted">{texts.trip.startShift}</Label>
        )}
        {isFinished(trip.status) &&
          (following?.pickupAt == null ? (
            <Button kind="primary" title={texts.trip.toList} onPress={onBack} />
          ) : (
            <Button
              kind="primary"
              title={texts.trip.next(following.passengerName, time(following.pickupAt))}
              onPress={() => onOpen(following.id)}
            />
          ))}
        {others.map((step) => (
          <Button
            key={step}
            title={texts.steps[step]}
            busy={saving === step}
            disabled={saving !== null}
            onPress={() => choose(step)}
          />
        ))}
        {next !== undefined && (
          <Button
            kind="primary"
            title={texts.steps[next]}
            busy={saving === next}
            disabled={saving !== null}
            onPress={() => choose(next)}
          />
        )}
      </View>
    </View>
  );
}

function Row({ label, children }: { readonly label: string; readonly children: ReactNode }) {
  return (
    <View style={{ gap: 2 }}>
      <Label size="small" tone="muted">
        {label}
      </Label>
      {children}
    </View>
  );
}

function Place({ place }: { readonly place: DriverTrip['pickup'] }) {
  return (
    <>
      {place.label !== null && <Label strong>{place.label}</Label>}
      <Label selectable>{place.address}</Label>
      <Button title={texts.trip.navigate} onPress={() => openMaps(place.address)} />
    </>
  );
}

/** Full minutes since a moment, counted on while the screen is open. */
function useMinutesSince(moment: string | null): number | null {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 5000);
    return () => clearInterval(timer);
  }, []);
  return moment === null ? null : Math.max(0, Math.floor((now - Date.parse(moment)) / 60_000));
}
