import { MOST_RECORDING_MS } from '@armoosa/domain';
import { randomUUID } from 'expo-crypto';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { PermissionsAndroid, Platform } from 'react-native';
import { z } from 'zod';
import { accountSchema, storageName, type Account } from '../lib/account';
import { api } from '../lib/api';
import { askForLocation } from '../lib/location';
import { forget, load, save } from '../lib/storage';
import { texts } from '../texts';
import { PositionStore } from './position-store';

const TASK = 'shift-location';
/** Saved, because the phone can start the app in the background without any screen. */
const RECORDING = 'recording';

const recordingSchema = z.object({
  account: accountSchema,
  runId: z.uuid(),
  startedAt: z.number(),
});
export type Recording = z.infer<typeof recordingSchema>;

/** `open-only`: the phone gives no location in the background, for example in a browser. */
export type RecordingStatus = 'on' | 'open-only' | 'refused';

const OPTIONS: Location.LocationTaskOptions = {
  accuracy: Location.Accuracy.High,
  timeInterval: 10_000,
  // A standing phone has to report too. `isWorthSaving` decides what is kept.
  distanceInterval: 0,
  // iPhone: a blue sign shows that the location is in use, and a long stop does not end it.
  activityType: Location.ActivityType.AutomotiveNavigation,
  pausesUpdatesAutomatically: false,
  showsBackgroundLocationIndicator: true,
  // Android: a visible notification, so the app needs no permission for "all the time".
  foregroundService: {
    notificationTitle: texts.recording.notification,
    notificationBody: texts.recording.notificationText,
  },
};

let active: Recording | null = null;
let status: RecordingStatus | null = null;
let askedForRun: string | null = null;
/** A phone first answers with the last place it knows, which can be hours old. */
let freshFrom = 0;
let watching: Location.LocationSubscription | null = null;
let changing: Promise<unknown> = Promise.resolve();
let beforeSending: (() => Promise<void>) | null = null;
let opened: { readonly name: string; readonly store: PositionStore } | null = null;

const isOver = ({ startedAt }: Recording) => Date.now() > startedAt + MOST_RECORDING_MS;

function storeOf(account: Account): PositionStore {
  const name = storageName(account, '');
  if (opened?.name !== name) {
    const store = new PositionStore({
      send: (path, body) => api.send(`companies/${account.companyId}/${path}`, body),
      load: (key, schema) => load(storageName(account, key), schema),
      save: (key, value) => save(storageName(account, key), value),
    });
    opened = { name, store };
  }
  return opened.store;
}

async function receive(locations: readonly Location.LocationObject[]): Promise<void> {
  active ??= await load(RECORDING, recordingSchema);
  if (active === null || isOver(active)) {
    await record(null);
    return;
  }
  const { account, runId } = active;
  const store = storeOf(account);
  const isNew = await store.add(
    locations.flatMap(({ coords: { latitude, longitude, accuracy }, timestamp }) =>
      accuracy === null || timestamp < freshFrom
        ? []
        : [{ id: randomUUID(), runId, at: timestamp, latitude, longitude, accuracy }],
    ),
  );
  if (isNew) {
    await beforeSending?.();
    await store.sync();
  }
}

// At the top level, because a phone that starts the app in the background opens no screen.
TaskManager.defineTask<{ locations: Location.LocationObject[] }>(TASK, async ({ data, error }) => {
  if (error === null) {
    await receive(data.locations);
  }
});

/** Once for each shift, because the question itself brings the app back to the front. */
async function askOnce(runId: string): Promise<void> {
  if (askedForRun === runId) {
    return;
  }
  askedForRun = runId;
  await askForLocation();
  if (Platform.OS === 'android') {
    // Without it the recording works too, but its notification is hidden.
    await PermissionsAndroid.request('android.permission.POST_NOTIFICATIONS').catch(
      () => undefined,
    );
  }
}

async function start(runId: string): Promise<RecordingStatus> {
  await askOnce(runId);
  const { granted } = await Location.getForegroundPermissionsAsync();
  if (!granted) {
    return 'refused';
  }
  if (await TaskManager.isAvailableAsync()) {
    try {
      await Location.startLocationUpdatesAsync(TASK, OPTIONS);
      watching?.remove();
      watching = null;
      return 'on';
    } catch {
      // For example Expo Go, which has no permission for the background.
    }
  }
  watching ??= await Location.watchPositionAsync(OPTIONS, (location) => void receive([location]));
  return 'open-only';
}

async function stop(): Promise<void> {
  watching?.remove();
  watching = null;
  if (await TaskManager.isAvailableAsync()) {
    if (await Location.hasStartedLocationUpdatesAsync(TASK)) {
      await Location.stopLocationUpdatesAsync(TASK);
    }
  }
}

async function change(next: Recording | null): Promise<RecordingStatus | null> {
  if (next === null || isOver(next)) {
    active = null;
    status = null;
    await forget(RECORDING);
    await stop();
    return null;
  }
  await save(RECORDING, next);
  active = next;
  // Android starts it only while the app is open, so a running one is never started again.
  if (status !== 'on') {
    if (status === null) {
      freshFrom = Date.now();
    }
    status = await start(next.runId).catch(() => 'refused' as const);
  }
  return status;
}

/** Records this shift from now on, or nothing. Changes wait for each other. */
export function record(next: Recording | null): Promise<RecordingStatus | null> {
  const result = changing.then(() => change(next));
  changing = result.catch(() => undefined);
  return result;
}

/** Steps go first, because the server takes positions only after the start of the shift. */
export function sendFirst(send: (() => Promise<void>) | null): void {
  beforeSending = send;
}

export const sendPositions = (account: Account): Promise<void> => storeOf(account).sync();

/** Ends the recording before a sign-out. Answers whether positions still wait on the phone. */
export async function leaveRecording(account: Account): Promise<boolean> {
  await record(null);
  const store = storeOf(account);
  const tooLong = new Promise<void>((resolve) => setTimeout(resolve, 3000));
  await Promise.race([store.sync().catch(() => undefined), tooLong]);
  const waits = !(await store.isEmpty());
  opened = null;
  return waits;
}
