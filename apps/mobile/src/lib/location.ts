import type { Location as SavedLocation } from '@armoosa/contracts';
import * as Location from 'expo-location';

/** A driver must never wait long for a satellite, for example in an underground garage. */
const MOST_MS = 5000;

export async function askForLocation(): Promise<void> {
  await Location.requestForegroundPermissionsAsync().catch(() => undefined);
}

/** Where the phone is, or `null`. A missing location never stops the work. */
export async function findLocation(): Promise<SavedLocation | null> {
  const search = async () => {
    const { granted } = await Location.getForegroundPermissionsAsync();
    if (!granted) {
      return null;
    }
    const { coords } = await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.High,
    });
    const { latitude, longitude, accuracy } = coords;
    return { latitude, longitude, accuracy: accuracy ?? 0 };
  };
  const tooLong = new Promise<null>((resolve) => setTimeout(() => resolve(null), MOST_MS));
  return Promise.race([search().catch(() => null), tooLong]);
}
