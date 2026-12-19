'use client';

import type { RecordKind } from '@armoosa/contracts';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/button';
import { Notice, Skeleton } from '@/components/feedback';
import { Sheet } from '@/components/sheet';
import { DriverDispatchers } from '@/features/dispatchers/dispatcher-form';
import { CancelPlanned } from '@/features/schedules/cancel-planned';
import { UpdateRuns, useHasDifferences } from '@/features/schedules/update-runs';
import { OdometerHistory } from '@/features/vehicles/odometer-history';
import { useErrorText } from '@/lib/use-error-text';
import { RECORD_FORMS } from './forms';
import { useRecord } from './queries';
import { RecordForm } from './record-form';
import { TASK_ICONS, useTasks, type Task } from './record-row';

interface RecordSheetProps {
  readonly kind: RecordKind;
  readonly id: string | null;
  /** A task that was chosen in the list. */
  readonly startsWith?: Task | null;
  /** For a new record: another title than usual, and its first values. */
  readonly newTitle?: string;
  readonly starts?: Readonly<Record<string, string>>;
  readonly onClose: () => void;
}

/** One record with its form and everything else that can be done with it. */
export function RecordSheet({
  kind,
  id,
  startsWith = null,
  newTitle,
  starts,
  onClose,
}: RecordSheetProps) {
  const t = useTranslations('records');
  const kinds = useTranslations('recordKinds');
  const errorText = useErrorText();
  const { tasks, names } = useTasks(kind);
  const record = useRecord(kind, id);
  const [dirty, setDirty] = useState(false);
  const [asksToDiscard, setAsksToDiscard] = useState(false);
  /** Something else than the form is open. */
  const [task, setTask] = useState<Exclude<Task, 'delete'> | 'updateRunsAfterSave' | null>(
    startsWith === 'delete' ? null : startsWith,
  );
  const endTask = () => setTask(null);
  const ready = id === null || record.data !== undefined;
  const hasDifferences = useHasDifferences(id ?? '');
  // The form has its own button to delete.
  const others = tasks.filter((name) => name !== 'delete');

  return (
    <Sheet
      title={id === null ? (newTitle ?? kinds(`${kind}.add`)) : kinds(`${kind}.one`)}
      closeLabel={t('close')}
      size={RECORD_FORMS[kind].isWide === true ? 'large' : 'small'}
      onClose={() => (dirty ? setAsksToDiscard(true) : onClose())}
    >
      {record.isError && (
        <div className="p-5">
          <Notice tone="danger">{errorText(record.error)}</Notice>
        </div>
      )}
      {!ready && !record.isError && <Skeleton rows={8} />}
      {task === 'cancelTrips' && id !== null && <CancelPlanned orderId={id} onBack={endTask} />}
      {task === 'dispatchers' && id !== null && (
        <DriverDispatchers driverId={id} onDone={endTask} />
      )}
      {task === 'odometer' && id !== null && <OdometerHistory vehicleId={id} onBack={endTask} />}
      {(task === 'updateRuns' || task === 'updateRunsAfterSave') && id !== null && (
        // The form still has the values from before saving, so it is not shown again.
        <UpdateRuns
          scheduleId={id}
          afterSave={task === 'updateRunsAfterSave'}
          onBack={task === 'updateRuns' ? endTask : onClose}
        />
      )}
      {others.length > 0 && id !== null && ready && task === null && (
        // Leaving the form would lose what was typed.
        <div className="border-line flex flex-wrap gap-2 border-b px-5 py-2.5">
          {others.map((name) => {
            const Icon = TASK_ICONS[name];
            return (
              <Button key={name} disabled={dirty} onClick={() => setTask(name)}>
                <Icon aria-hidden className="size-4" />
                {names[name]}
              </Button>
            );
          })}
        </div>
      )}
      {ready && task === null && (
        <RecordForm
          // A newer version starts the form again with its values.
          key={record.data?.version}
          kind={kind}
          opened={record.data ?? null}
          starts={id === null ? starts : undefined}
          onClose={onClose}
          onReload={() => void record.refetch().then(() => setDirty(false))}
          onSaved={
            tasks.includes('updateRuns') && id !== null
              ? () => {
                  setDirty(false);
                  void hasDifferences().then((found) =>
                    found ? setTask('updateRunsAfterSave') : onClose(),
                  );
                }
              : undefined
          }
          startsWithDelete={startsWith === 'delete'}
          asksToDiscard={asksToDiscard}
          onKeepEditing={() => setAsksToDiscard(false)}
          onDirtyChange={setDirty}
        />
      )}
    </Sheet>
  );
}
