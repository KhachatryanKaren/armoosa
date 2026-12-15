import AsyncStorage from '@react-native-async-storage/async-storage';
import { AESEncryptionKey, aesDecryptAsync, aesEncryptAsync, AESSealedData } from 'expo-crypto';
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

/** Texts on the phone. Trips contain patient data, so everything is encrypted. */
export const vault = {
  async write(name: string, text: string): Promise<void> {
    const sealed = await aesEncryptAsync(new TextEncoder().encode(text), await dataKey());
    await AsyncStorage.setItem(name, await sealed.combined('base64'));
  },
  /** Fails if the text was saved with another key. */
  async read(name: string): Promise<string | null> {
    const saved = await AsyncStorage.getItem(name);
    return saved === null
      ? null
      : new TextDecoder().decode(
          await aesDecryptAsync(AESSealedData.fromCombined(saved), await dataKey()),
        );
  },
  names: async (): Promise<readonly string[]> => AsyncStorage.getAllKeys(),
  remove: (names: readonly string[]): Promise<void> => AsyncStorage.multiRemove([...names]),
  async forgetKey(): Promise<void> {
    loadedKey = null;
    await deleteSecret(KEY);
  },
};
