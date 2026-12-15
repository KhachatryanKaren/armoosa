import AsyncStorage from '@react-native-async-storage/async-storage';
import { AESEncryptionKey, aesDecryptAsync, aesEncryptAsync, AESSealedData } from 'expo-crypto';
import type { z } from 'zod';
import { storageName, type Account } from './account';
import { deleteSecret, readSecret, saveSecret } from './secrets';

const KEY = 'data-key';
let loadedKey: Promise<AESEncryptionKey> | null = null;

async function loadKey(): Promise<AESEncryptionKey> {
  const saved = await readSecret(KEY);
  if (saved !== null) {
    return AESEncryptionKey.import(saved, 'base64');
  }
  const key = await AESEncryptionKey.generate();
  await saveSecret(KEY, await key.encoded('base64'));
  return key;
}

const dataKey = () => (loadedKey ??= loadKey());

/** Saves a value on the phone. Trips contain patient data, so everything is encrypted. */
export async function save(name: string, value: unknown): Promise<void> {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  const sealed = await aesEncryptAsync(bytes, await dataKey());
  await AsyncStorage.setItem(name, await sealed.combined('base64'));
}

/** `null` if nothing is saved, or if another version of the app saved it in another shape. */
export async function load<T>(name: string, schema: z.ZodType<T>): Promise<T | null> {
  const saved = await AsyncStorage.getItem(name);
  if (saved === null) {
    return null;
  }
  try {
    const bytes = await aesDecryptAsync(AESSealedData.fromCombined(saved), await dataKey());
    return schema.parse(JSON.parse(new TextDecoder().decode(bytes)));
  } catch {
    return null;
  }
}

export const forget = (name: string): Promise<void> => AsyncStorage.removeItem(name);

/**
 * Deletes what is saved for this driver. The key goes too, so nothing can be read any more,
 * unless steps of another driver still wait on this phone.
 */
export async function forgetAccount(account: Account): Promise<void> {
  const own = storageName(account, '');
  const names = await AsyncStorage.getAllKeys();
  await AsyncStorage.multiRemove(names.filter((name) => name.startsWith(own)));
  if (names.every((name) => name.startsWith(own))) {
    loadedKey = null;
    await deleteSecret(KEY);
  }
}
