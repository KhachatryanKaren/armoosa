/**
 * Browser preview for development. A browser has no safe place for secrets,
 * so they live only as long as the tab. The real app uses `secrets.native.ts`.
 */
export const readSecret = (name: string): Promise<string | null> =>
  Promise.resolve(sessionStorage.getItem(name));

export const saveSecret = (name: string, value: string): Promise<void> =>
  Promise.resolve(sessionStorage.setItem(name, value));

export const deleteSecret = (name: string): Promise<void> =>
  Promise.resolve(sessionStorage.removeItem(name));
