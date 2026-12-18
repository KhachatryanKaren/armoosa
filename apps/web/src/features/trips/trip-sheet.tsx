'use client';

import { canEditTrip } from '@armoosa/domain';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Notice, Skeleton } from '@/components/feedback';
import { Sheet } from '@/components/sheet';
import { useCompany } from '@/features/auth/session';
import { useErrorText } from '@/lib/use-error-text';
import { useOpenedTrip } from './queries';
import { TripDetails } from './trip-details';
import { TripForm } from './trip-form';

export const TRIP_TASKS = ['edit', 'cancel'] as const;
export type TripTask = (typeof TRIP_TASKS)[number];
export const NEW_TRIP = 'new';
export const OUTSIDE_TRIP = 'outside';

interface TripSheetProps {
  /** `null` for a new trip. */
  readonly id: string | null;
  /** A new trip that was already done outside the system. */
  readonly outside?: boolean;
  /** Day of a new trip. Today when it is missing. */
  readonly day?: string;
  /** What was chosen in the list. Ignored when the trip does not allow it any more. */
  readonly startsWith?: TripTask | null;
  readonly onClose: () => void;
}

export function TripSheet({
  id,
  outside = false,
  day,
  startsWith = null,
  onClose,
}: TripSheetProps) {
  const t = useTranslations('trips');
  const errorText = useErrorText();
  const opened = useOpenedTrip(id);
  const { can } = useCompany();
  const [chosen, setEditing] = useState<'plan' | 'correct' | null>(
    startsWith === 'edit' && can('trips:edit') ? 'plan' : null,
  );
  const [dirty, setDirty] = useState(false);
  // The list can be older than the trip: the driver may have finished it already.
  const isTooLate =
    chosen === 'plan' && !dirty && opened.data && !canEditTrip(opened.data.trip.status);
  const editing = isTooLate ? null : chosen;
  const [asksToDiscard, setAsksToDiscard] = useState(false);
  const stopEditing = () => {
    setEditing(null);
    setDirty(false);
    setAsksToDiscard(false);
  };
  const leaving = {
    asksToDiscard,
    onKeepEditing: () => setAsksToDiscard(false),
    onDirtyChange: setDirty,
  };

  let title = outside ? t('outside.add') : t('add');
  if (id !== null) {
    const number = opened.data?.trip.number ?? '';
    title = { plan: t('edit'), correct: t('correct.openDetails'), none: t('one', { number }) }[
      editing ?? 'none'
    ];
  }

  return (
    <Sheet
      title={title}
      closeLabel={t('close')}
      size={id === null || editing !== null ? 'large' : 'medium'}
      onClose={() => (dirty ? setAsksToDiscard(true) : onClose())}
    >
      {opened.isError && (
        <div className="p-5">
          <Notice tone="danger">{errorText(opened.error)}</Notice>
        </div>
      )}
      {id !== null && opened.isPending && <Skeleton rows={8} />}
      {id === null && (
        <TripForm
          opened={null}
          mode={outside ? 'outside' : 'plan'}
          day={day}
          onDone={onClose}
          onCancel={onClose}
          {...leaving}
        />
      )}
      {opened.data !== undefined &&
        (editing === null ? (
          <TripDetails
            opened={opened.data}
            startsWithCancel={startsWith === 'cancel'}
            onEdit={setEditing}
          />
        ) : (
          <TripForm
            opened={opened.data}
            mode={editing}
            onDone={stopEditing}
            onCancel={stopEditing}
            {...leaving}
          />
        ))}
    </Sheet>
  );
}
