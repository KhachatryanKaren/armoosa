import type { DriverWork } from '@armoosa/contracts';
import { useEffect, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import type { Account } from '../lib/account';
import { record, recordingStatus, sendFirst, sendPositions } from './recorder';
import type { TrackingStatus } from './tracking';
import type { WorkSnapshot, WorkStore } from './work-store';

export const openShiftOf = (work: DriverWork | null) =>
  work?.runs.find(({ shift }) => shift !== null && shift.endedAt === null);

/** Records the way of the driver from the start to the end of the shift. `null`: no shift. */
export function useRecording(
  account: Account,
  snapshot: WorkSnapshot,
  store: WorkStore,
): TrackingStatus | null {
  const { isReady, isOffline, work } = snapshot;
  const run = openShiftOf(work);
  const runId = run?.id;
  const startedAt = run?.shift?.startedAt;

  useEffect(() => {
    if (!isReady) {
      return;
    }
    const apply = () =>
      void record(
        runId === undefined || startedAt === undefined
          ? null
          : { account, runId, startedAt: Date.parse(startedAt) },
      );
    apply();
    // The driver may come back from the settings with a new permission.
    const returned = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        apply();
      }
    });
    return () => returned.remove();
  }, [isReady, account, runId, startedAt]);

  // Positions that are left from before, for example from a shift that ended without internet.
  useEffect(() => {
    if (isReady && !isOffline) {
      void sendPositions(account);
    }
  }, [isReady, isOffline, account, work]);

  useEffect(() => {
    sendFirst(() => (store.getSnapshot().waiting > 0 ? store.sync() : Promise.resolve()));
    return () => {
      sendFirst(null);
      void record(null);
    };
  }, [store]);

  return useSyncExternalStore(recordingStatus.subscribe, recordingStatus.get, recordingStatus.get);
}
