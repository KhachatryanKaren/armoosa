import type { Location } from '@armoosa/contracts';

/** A driver must never wait long for a location. */
const MOST_MS = 5000;

/** Where this computer or phone is, or `null`. A missing location never stops the work. */
export const findLocation = (): Promise<Location | null> =>
  new Promise((resolve) => {
    // The browser does not count the time of its own question.
    setTimeout(() => resolve(null), MOST_MS);
    navigator.geolocation.getCurrentPosition(
      ({ coords: { latitude, longitude, accuracy } }) => resolve({ latitude, longitude, accuracy }),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: MOST_MS },
    );
  });
