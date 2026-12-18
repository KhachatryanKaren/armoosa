import type { DriverRun, DriverTrip } from '@armoosa/contracts';
import { driverSteps, type InspectionPhase } from '@armoosa/domain';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, Linking, Platform, ScrollView, View } from 'react-native';
import type { Account } from '../lib/account';
import { formatDay, formatTime } from '../lib/format';
import { randomId } from '../lib/random-id';
import { useColors } from '../theme';
import { errorText, texts } from '../texts';
import { Button, Label, Notice } from '../ui';
import type { StepAction } from '../work/actions';
import { knownReadings } from '../work/odometer';
import type { TrackingStatus } from '../work/tracking';
import { openShiftOf, useRecording } from '../work/use-recording';
import { useWork, type WatchOffice } from '../work/use-work';
import type { WorkSnapshot, WorkStore } from '../work/work-store';
import { FinishForm } from './finish-form';
import { InspectionForm } from './inspection-form';
import { MessageNotice, MessagesScreen, type TripPlace } from './messages-screen';
import { PlanNotice } from './plan-notice';
import { RunCard } from './run-card';
import { TripScreen } from './trip-screen';

interface WorkScreenProps {
  readonly account: Account;
  readonly watchOffice: WatchOffice;
  readonly onEnded: () => void;
  readonly onSignOut: (keeps: boolean) => Promise<void>;
}

export function WorkScreen({ account, watchOffice, onEnded, onSignOut }: WorkScreenProps) {
  const colors = useColors();
  const [snapshot, store] = useWork(account, onEnded, watchOffice);
  const recording = useRecording(account, snapshot, store);
  const [openedId, setOpenedId] = useState<string | null>(null);
  const [inspecting, setInspecting] = useState<{
    readonly runId: string;
    readonly phase: InspectionPhase;
  } | null>(null);
  const [finishingId, setFinishingId] = useState<string | null>(null);
  const { work } = snapshot;
  const [messages, setMessages] = useState<'all' | TripPlace | null>(null);
  const notices = work !== null && (
    <>
      <PlanNotice
        changes={snapshot.changes}
        timezone={work.timezone}
        onRead={() => store.confirmPlan()}
      />
      <MessageNotice unread={work.unreadMessages} onOpen={() => setMessages('all')} />
    </>
  );
  const isInside =
    openedId !== null || inspecting !== null || finishingId !== null || messages !== null;

  // The back button of Android goes to the list and does not close the app.
  useEffect(() => {
    if (!isInside || Platform.OS !== 'android') {
      return;
    }
    const listener = BackHandler.addEventListener('hardwareBackPress', () => {
      setOpenedId(null);
      setInspecting(null);
      setFinishingId(null);
      setMessages(null);
      return true;
    });
    return () => listener.remove();
  }, [isInside]);

  // Above an opened trip, which is still there afterwards.
  if (work !== null && messages !== null) {
    return (
      <MessagesScreen
        account={account}
        timezone={work.timezone}
        version={work}
        trip={messages === 'all' ? null : messages}
        onRead={() => void store.sync()}
        onBack={() => setMessages(null)}
      />
    );
  }

  const opened = work?.runs
    .flatMap((run) => run.trips.map((trip): [DriverRun, DriverTrip] => [run, trip]))
    .find(([, trip]) => trip.id === openedId);
  if (work !== null && opened !== undefined) {
    const [run, trip] = opened;
    return (
      <TripScreen
        key={trip.id}
        trip={trip}
        isOnShift={run.shift !== null && run.shift.endedAt === null}
        work={work}
        known={knownReadings(run)}
        notice={notices}
        following={run.trips.find(({ status }) => driverSteps(status).length > 0) ?? null}
        onOpen={setOpenedId}
        onBack={() => setOpenedId(null)}
        onMessage={() => setMessages({ id: trip.id, number: trip.number })}
        onStep={(step: Omit<StepAction, 'id' | 'kind' | 'runId' | 'tripId'>) =>
          store.add({ ...step, id: randomId(), kind: 'step', runId: run.id, tripId: trip.id })
        }
      />
    );
  }

  const inspected = work?.runs.find(({ id }) => id === inspecting?.runId);
  const form = work?.forms.find(({ phase }) => phase === inspecting?.phase);
  if (inspecting !== null && inspected !== undefined && form !== undefined) {
    return (
      <InspectionForm
        // Another vehicle needs a new look.
        key={inspected.vehicleId}
        form={form}
        vehicleName={inspected.vehicleName}
        hasLift={inspected.vehicleHasLift}
        onBack={() => setInspecting(null)}
        onSave={(result) => {
          store.add({
            ...result,
            id: randomId(),
            kind: 'inspect',
            runId: inspecting.runId,
            phase: inspecting.phase,
            vehicleId: inspected.vehicleId,
            at: Date.now(),
          });
          setInspecting(null);
        }}
      />
    );
  }

  const finishing = work?.runs.find(({ id }) => id === finishingId);
  if (finishing !== undefined) {
    return (
      <FinishForm
        known={knownReadings(finishing)}
        onBack={() => setFinishingId(null)}
        onSave={(odometer, signature) => {
          const { id: runId } = finishing;
          store.add({ id: randomId(), kind: 'finish', runId, at: Date.now(), odometer, signature });
          setFinishingId(null);
        }}
      />
    );
  }

  const openShift = openShiftOf(work);
  const days = [...new Set(work?.runs.map(({ serviceDate }) => serviceDate))];

  return (
    <View style={{ flex: 1 }}>
      {notices}
      <ScrollView contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 40 }}>
        <Header account={account} snapshot={snapshot} store={store} onSignOut={onSignOut} />
        {work !== null && <Button title={texts.messages.open} onPress={() => setMessages('all')} />}
        {recording !== null && <RecordingNotice status={recording} />}
        {snapshot.problem !== null && <Notice tone="danger">{errorText(snapshot.problem)}</Notice>}
        {snapshot.refusals.map(({ action, code }) => (
          <Notice key={action.id} tone="danger">
            <Label tone="danger" strong>
              {texts.sync.refused}
            </Label>
            <Label tone="danger">
              {[
                nameOf(action, work?.runs ?? []),
                work && formatTime(new Date(action.at).toISOString(), work.timezone),
              ]
                .filter((part) => part !== null)
                .join(', ')}
            </Label>
            <Label tone="danger">{errorText(code)}</Label>
            <Button title={texts.sync.read} onPress={() => store.dismiss(action.id)} />
          </Notice>
        ))}
        {work === null && snapshot.problem === null && !snapshot.isOffline && (
          <ActivityIndicator color={colors.accent} accessibilityLabel={texts.loading} />
        )}
        {work?.runs.length === 0 && <Label tone="muted">{texts.runs.none}</Label>}
        {work !== null &&
          days.map((day) => (
            <View key={day} style={{ gap: 12 }}>
              <Label size="large" strong accessibilityRole="header">
                {day === work.today ? `${texts.runs.today}, ${formatDay(day)}` : formatDay(day)}
              </Label>
              {work.runs
                .filter(({ serviceDate }) => serviceDate === day)
                .map((run) => (
                  <RunCard
                    key={run.id}
                    run={run}
                    phases={work.forms.map(({ phase }) => phase)}
                    timezone={work.timezone}
                    canStart={day <= work.today}
                    hasOtherShift={openShift !== undefined && openShift.id !== run.id}
                    onOpen={setOpenedId}
                    onInspect={(phase) => setInspecting({ runId: run.id, phase })}
                    onStart={(odometer) =>
                      store.add({
                        id: randomId(),
                        kind: 'start',
                        runId: run.id,
                        at: Date.now(),
                        odometer,
                        signature: null,
                      })
                    }
                    onFinish={() => setFinishingId(run.id)}
                  />
                ))}
            </View>
          ))}
      </ScrollView>
    </View>
  );
}

/** The driver always sees whether the phone records the way. */
function RecordingNotice({ status }: { readonly status: TrackingStatus }) {
  if (status === 'refused') {
    return (
      <Notice tone="warning">
        <Label tone="warning">{texts.recording.refused}</Label>
        {Platform.OS !== 'web' && (
          <Button title={texts.recording.settings} onPress={() => void Linking.openSettings()} />
        )}
      </Notice>
    );
  }
  return (
    <Label size="small" tone="muted">
      {status === 'on' ? texts.recording.on : texts.recording.openOnly}
    </Label>
  );
}

function nameOf(
  action: WorkSnapshot['refusals'][number]['action'],
  runs: readonly DriverRun[],
): string | null {
  if (action.kind !== 'step') {
    const step =
      action.kind === 'inspect' ? texts.inspection.title[action.phase] : texts.runs[action.kind];
    const run = runs.find(({ id }) => id === action.runId);
    return run === undefined ? step : `${run.name}: ${step}`;
  }
  const trip = runs.flatMap(({ trips }) => trips).find(({ id }) => id === action.tripId);
  const step = texts.steps[action.to];
  return trip === undefined ? step : `${texts.trip.number(trip.number)}: ${step}`;
}

interface HeaderProps {
  readonly account: Account;
  readonly snapshot: WorkSnapshot;
  readonly store: WorkStore;
  readonly onSignOut: (keeps: boolean) => Promise<void>;
}

function Header({ account, snapshot, store, onSignOut }: HeaderProps) {
  const { waiting, isOffline, refusals } = snapshot;
  const [asks, setAsks] = useState(false);
  const [hasFailed, setHasFailed] = useState(false);
  const isLeaving = useRef(false);
  const keeps = waiting > 0 || refusals.length > 0;

  const leave = async () => {
    if (!isLeaving.current) {
      isLeaving.current = true;
      setHasFailed(false);
      await store.saved();
      try {
        await onSignOut(keeps);
      } catch {
        // The website cannot delete its login without the server.
        setHasFailed(true);
      }
      isLeaving.current = false;
    }
  };
  const status = isOffline
    ? waiting === 0
      ? texts.sync.offline
      : texts.sync.waiting(waiting)
    : waiting === 0
      ? texts.sync.done
      : texts.sync.sending(waiting);

  return (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Label size="large" strong style={{ flex: 1 }}>
          {account.companyName}
        </Label>
        <Button
          kind="quiet"
          title={texts.signOut.open}
          onPress={() => (waiting > 0 ? setAsks(true) : void leave())}
        />
      </View>
      {hasFailed && <Notice tone="danger">{texts.errors.unreachable}</Notice>}
      {asks && waiting > 0 && (
        <Notice tone="warning">
          <Label tone="warning">{texts.signOut.waits(waiting)}</Label>
          <Button title={texts.signOut.anyway} onPress={() => void leave()} />
          <Button kind="quiet" title={texts.close} onPress={() => setAsks(false)} />
        </Notice>
      )}
      <Notice tone={isOffline ? 'warning' : 'accent'}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Label size="small" tone={isOffline ? 'warning' : 'accent'} style={{ flex: 1 }}>
            {status}
          </Label>
          <Button kind="quiet" title={texts.sync.again} onPress={() => void store.sync()} />
        </View>
      </Notice>
    </View>
  );
}
