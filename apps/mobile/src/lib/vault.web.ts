import type { vault as phoneVault } from './vault';

/** The website saves other things here too. */
const PREFIX = 'driver:';
const DATABASE = 'driver-vault';
const KEYS = 'keys';
const KEY = 'data-key';
const ALGORITHM = 'AES-GCM';
const IV_BYTES = 12;

let loadedKey: Promise<CryptoKey> | null = null;

const answerOf = <T>(request: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB failed'));
  });

async function withKeys<T>(work: (keys: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const opening = indexedDB.open(DATABASE, 1);
  opening.onupgradeneeded = () => void opening.result.createObjectStore(KEYS);
  const database = await answerOf(opening);
  try {
    return await answerOf(work(database.transaction(KEYS, 'readwrite').objectStore(KEYS)));
  } finally {
    database.close();
  }
}

/** The browser uses this key but never shows it, not even to this code. */
async function loadKey(): Promise<CryptoKey> {
  const saved = await withKeys((keys) => keys.get(KEY) as IDBRequest<CryptoKey | undefined>);
  if (saved !== undefined) {
    return saved;
  }
  const key = await crypto.subtle.generateKey({ name: ALGORITHM, length: 256 }, false, [
    'encrypt',
    'decrypt',
  ]);
  await withKeys((keys) => keys.put(key, KEY));
  return key;
}

const dataKey = () => (loadedKey ??= loadKey());

const toBase64 = (bytes: Uint8Array) =>
  btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(''));
const fromBase64 = (text: string) => Uint8Array.from(atob(text), (sign) => sign.charCodeAt(0));

/** The same as on the phone, for the driver screens on the website. */
export const vault: typeof phoneVault = {
  async write(name, text) {
    const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
    const sealed = await crypto.subtle.encrypt(
      { name: ALGORITHM, iv },
      await dataKey(),
      new TextEncoder().encode(text),
    );
    localStorage.setItem(
      PREFIX + name,
      toBase64(new Uint8Array([...iv, ...new Uint8Array(sealed)])),
    );
  },
  async read(name) {
    const saved = localStorage.getItem(PREFIX + name);
    if (saved === null) {
      return null;
    }
    const bytes = fromBase64(saved);
    const opened = await crypto.subtle.decrypt(
      { name: ALGORITHM, iv: bytes.slice(0, IV_BYTES) },
      await dataKey(),
      bytes.slice(IV_BYTES),
    );
    return new TextDecoder().decode(opened);
  },
  names: () =>
    Promise.resolve(
      Object.keys(localStorage)
        .filter((name) => name.startsWith(PREFIX))
        .map((name) => name.slice(PREFIX.length)),
    ),
  remove(names) {
    names.forEach((name) => localStorage.removeItem(PREFIX + name));
    return Promise.resolve();
  },
  async forgetKey() {
    loadedKey = null;
    await withKeys((keys) => keys.delete(KEY));
  },
};
