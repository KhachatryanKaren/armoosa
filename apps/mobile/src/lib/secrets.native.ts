import * as SecureStore from 'expo-secure-store';

/** Keychain on iPhone, Keystore on Android. Nothing is copied to another phone. */
const OPTIONS = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY };

export const readSecret = (name: string): Promise<string | null> =>
  SecureStore.getItemAsync(name, OPTIONS);

export const saveSecret = (name: string, value: string): Promise<void> =>
  SecureStore.setItemAsync(name, value, OPTIONS);

export const deleteSecret = (name: string): Promise<void> =>
  SecureStore.deleteItemAsync(name, OPTIONS);
