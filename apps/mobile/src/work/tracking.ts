import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { PermissionsAndroid, Platform } from 'react-native';
import { askForLocation } from '../lib/location';
import { texts } from '../texts';
import { speedOf, type Position } from './positions';

const TASK = 'shift-location';

/** `open-only`: there is no location in the background, for example in a browser. */
export type TrackingStatus = 'on' | 'open-only' | 'refused';
export type Found = Omit<Position, 'id' | 'runId'>;

interface Listener {
  readonly onFound: (found: readonly Found[]) => Promise<void>;
  readonly onRefused: () => void;
}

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

let listener: Listener | null = null;
let watching: Location.LocationSubscription | null = null;

export function listen(next: Listener): void {
  listener = next;
}

const tell = async (locations: readonly Location.LocationObject[]) =>
  listener?.onFound(
    locations.flatMap(({ coords: { latitude, longitude, accuracy, speed }, timestamp }) =>
      accuracy === null
        ? []
        : [{ at: timestamp, latitude, longitude, accuracy, speed: speedOf({ speed, accuracy }) }],
    ),
  );

// At the top level, because a phone that starts the app in the background opens no screen.
TaskManager.defineTask<{ locations: Location.LocationObject[] }>(TASK, async ({ data, error }) => {
  if (error === null) {
    await tell(data.locations);
  }
});

/** `asks`: only once for a shift, because the question itself brings the app back to the front. */
export async function startTracking(asks: boolean): Promise<TrackingStatus> {
  if (asks) {
    await askForLocation();
    if (Platform.OS === 'android') {
      // Without it the recording works too, but its notification is hidden.
      await PermissionsAndroid.request('android.permission.POST_NOTIFICATIONS').catch(
        () => undefined,
      );
    }
  }
  const { granted } = await Location.getForegroundPermissionsAsync();
  if (!granted) {
    return 'refused';
  }
  try {
    await Location.startLocationUpdatesAsync(TASK, OPTIONS);
    watching?.remove();
    watching = null;
    return 'on';
  } catch {
    // For example Expo Go, which has no permission for the background.
  }
  watching ??= await Location.watchPositionAsync(OPTIONS, (location) => void tell([location]));
  return 'open-only';
}

export async function stopTracking(): Promise<void> {
  watching?.remove();
  watching = null;
  if (await Location.hasStartedLocationUpdatesAsync(TASK)) {
    await Location.stopLocationUpdatesAsync(TASK);
  }
}
