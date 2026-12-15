import type { DriverWork } from '@armoosa/contracts';
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import type { Account } from '../lib/account';
import { record, sendFirst, sendPositions, type RecordingStatus } from './recorder';
import type { WorkSnapshot, WorkStore } from './work-store';

export const openShiftOf = (work: DriverWork | null) =>
  work?.runs.find(({ shift }) => shift !== null && shift.endedAt === null);

/** Records the way of the driver from the start to the end of the shift. `null`: no shift. */
export function useRecording(
  account: Account,
  snapshot: WorkSnapshot,
  store: WorkStore,
): RecordingStatus | null {
  const [status, setStatus] = useState<RecordingStatus | null>(null);
  const { isReady, isOffline, work } = snapshot;
  const run = openShiftOf(work);
  const runId = run?.id;
  const startedAt = run?.shift?.startedAt;

  useEffect(() => {
    if (!isReady) {
      return;
    }
    let isCurrent = true;
    const apply = async () => {
      const next = await record(
        runId === undefined || startedAt === undefined
          ? null
          : { account, runId, startedAt: Date.parse(startedAt) },
      );
      if (isCurrent) {
        setStatus(next);
      }
    };
    void apply();
    // The driver may come back from the settings with a new permission.
    const returned = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        void apply();
      }
    });
    return () => {
      isCurrent = false;
      returned.remove();
    };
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

  return status;
}
