import type { z } from 'zod';
import { storageName, type Account } from './account';
import { vault } from './vault';

export const save = (name: string, value: unknown): Promise<void> =>
  vault.write(name, JSON.stringify(value));

/** `null` if nothing is saved, or if another version of the app saved it in another shape. */
export async function load<T>(name: string, schema: z.ZodType<T>): Promise<T | null> {
  try {
    const saved = await vault.read(name);
    return saved === null ? null : schema.parse(JSON.parse(saved));
  } catch {
    return null;
  }
}

export const forget = (name: string): Promise<void> => vault.remove([name]);

/**
 * Deletes what is saved for this driver. The key goes too, so nothing can be read any more,
 * unless steps of another driver still wait here.
 */
export async function forgetAccount(account: Account): Promise<void> {
  const own = storageName(account, '');
  const names = await vault.names();
  await vault.remove(names.filter((name) => name.startsWith(own)));
  if (names.every((name) => name.startsWith(own))) {
    await vault.forgetKey();
  }
}
