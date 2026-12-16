const KEY = 'armoosa.renewal';

/** Used when the browser does not let the page save anything. */
let unsaved: string | null = null;

// `randomUUID` is missing on a page without https, for example a test on a phone.
const newId = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');

/**
 * The id for renewing the login of this browser. It stays the same until `endRenewal`, so a renewal
 * whose answer was lost can be repeated, also from another tab or after a reload.
 */
export function renewalId(): string {
  try {
    const saved = localStorage.getItem(KEY) ?? unsaved ?? newId();
    localStorage.setItem(KEY, saved);
    return saved;
  } catch {
    return (unsaved ??= newId());
  }
}

/** Only after the API has answered. The next renewal must have another id. */
export function endRenewal(): void {
  unsaved = null;
  try {
    localStorage.removeItem(KEY);
  } catch {
    // Nothing was saved.
  }
}
