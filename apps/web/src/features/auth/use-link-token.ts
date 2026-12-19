import { useSyncExternalStore } from 'react';

function subscribeToHash(listener: () => void): () => void {
  window.addEventListener('hashchange', listener);
  return () => window.removeEventListener('hashchange', listener);
}

/**
 * The secret of a link from an email, or `null` before the browser has read the address.
 * It is behind `#`, so browsers never send it to a server or write it to server logs.
 */
export const useLinkToken = () =>
  useSyncExternalStore(
    subscribeToHash,
    () => window.location.hash.slice(1),
    () => null,
  );
