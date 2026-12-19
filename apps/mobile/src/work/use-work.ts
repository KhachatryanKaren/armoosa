import { driverWorkSchema } from '@armoosa/contracts';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { storageName, type Account } from '../lib/account';
import { api } from '../lib/api';
import { load, save } from '../lib/storage';
import { WorkStore, type WorkSnapshot } from './work-store';

/** For the case that the feed of changes does not work, and to send again soon after a tunnel. */
const EVERY_MS = 20_000;

/** Tells about changes of the office. Returns how to stop. Must not change between renders. */
export type WatchOffice = (onChange: () => void) => () => void;

/** The work of one driver. Use a `key` for another account. */
export function useWork(
  account: Account,
  onSignedOut: () => void,
  watchOffice: WatchOffice,
): [WorkSnapshot, WorkStore] {
  const [store] = useState(() => {
    const company = `companies/${account.companyId}/`;
    return new WorkStore({
      fetchWork: () => api.get(`${company}driver/work`, driverWorkSchema),
      send: (path, body) => api.send(company + path, body),
      load: (name, schema) => load(storageName(account, name), schema),
      save: (name, value) => save(storageName(account, name), value),
      onSignedOut,
    });
  });

  useEffect(() => {
    void store.open();
    const timer = setInterval(() => {
      if (AppState.currentState === 'active') {
        void store.sync();
      }
    }, EVERY_MS);
    const returned = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        void store.sync();
      }
    });
    return () => {
      clearInterval(timer);
      returned.remove();
    };
  }, [store]);

  // Only while the driver looks at the app, because an open connection needs battery.
  useEffect(() => {
    let stop: (() => void) | null = null;
    const apply = (state: typeof AppState.currentState) => {
      if (state === 'active') {
        stop ??= watchOffice(() => void store.sync());
      } else if (state === 'background') {
        stop?.();
        stop = null;
      }
    };
    apply(AppState.currentState);
    const changed = AppState.addEventListener('change', apply);
    return () => {
      changed.remove();
      stop?.();
    };
  }, [store, watchOffice]);

  return [useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot), store];
}
