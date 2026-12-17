import { speedOf } from './positions';
import type * as phone from './tracking';

let listener: Parameters<typeof phone.listen>[0] | null = null;
let watchId: number | null = null;

export const listen: typeof phone.listen = (next) => {
  listener = next;
};

/** The browser asks by itself, and the answer can come much later. */
export const startTracking: typeof phone.startTracking = () => {
  watchId ??= navigator.geolocation.watchPosition(
    ({ coords: { latitude, longitude, accuracy, speed }, timestamp }) =>
      void listener?.onFound([
        { at: timestamp, latitude, longitude, accuracy, speed: speedOf({ speed, accuracy }) },
      ]),
    ({ code, PERMISSION_DENIED }) => {
      if (code === PERMISSION_DENIED) {
        void stopTracking();
        listener?.onRefused();
      }
    },
    { enableHighAccuracy: true },
  );
  return Promise.resolve('open-only');
};

export const stopTracking: typeof phone.stopTracking = () => {
  if (watchId !== null) {
    navigator.geolocation.clearWatch(watchId);
    watchId = null;
  }
  return Promise.resolve();
};
