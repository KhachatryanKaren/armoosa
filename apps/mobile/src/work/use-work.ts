import { driverWorkSchema } from '@armoosa/contracts';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { storageName, type Account } from '../lib/account';
import { api } from '../lib/api';
import { load, save } from '../lib/storage';
import { WorkStore, type WorkSnapshot } from './work-store';

/** Often enough to see changes of the office, and to send again soon after a tunnel. */
const EVERY_MS = 20_000;

/** The work of one driver. Use a `key` for another account. */
export function useWork(account: Account, onSignedOut: () => void): [WorkSnapshot, WorkStore] {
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

  return [useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot), store];
}
