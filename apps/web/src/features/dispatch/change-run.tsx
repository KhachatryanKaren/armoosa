'use client';

import type { BoardRun } from '@armoosa/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/button';
import { Notice } from '@/components/feedback';
import { Field, fieldAria, Textarea } from '@/components/field';
import { Sheet } from '@/components/sheet';
import { useCompany } from '@/features/auth/session';
import { ReferencePicker } from '@/features/records/reference-picker';
import { useRecordText } from '@/features/records/use-record-text';
import { api, ApiError } from '@/lib/api-client';
import { useErrorText, useFieldErrorText } from '@/lib/use-error-text';

/** Gives a run another driver or vehicle for the rest of the day, with a reason. */
export function ChangeRun({ run, onClose }: { run: BoardRun; onClose: () => void }) {
  const t = useTranslations('dispatch.change');
  const text = useRecordText();
  const errorText = useErrorText();
  const fieldError = useFieldErrorText();
  const { path } = useCompany();
  const client = useQueryClient();
  const [driverId, setDriverId] = useState(run.driverId ?? '');
  const [vehicleId, setVehicleId] = useState(run.vehicleId ?? '');
  const [reason, setReason] = useState('');
  const change = useMutation({
    mutationFn: () => api.send('PUT', path(`runs/${run.id}/crew`), { driverId, vehicleId, reason }),
    onSuccess: async () => {
      onClose();
      // The run is also shown in lists and in opened trips.
      await client.invalidateQueries();
    },
  });
  const problem = fieldError(
    change.error instanceof ApiError ? change.error.fields.reason : undefined,
  );

  return (
    <Sheet title={t('title', { name: run.name })} closeLabel={t('close')} onClose={onClose}>
      <form
        noValidate
        className="flex min-h-0 flex-1 flex-col"
        onSubmit={(event) => {
          event.preventDefault();
          change.mutate();
        }}
      >
        <div className="flex flex-1 flex-col gap-5 overflow-y-auto p-5">
          <p className="text-muted">{t('text')}</p>
          {change.isError && problem === undefined && (
            <Notice tone="danger">{errorText(change.error)}</Notice>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="driverId" label={text.field('driverId')}>
              <ReferencePicker
                id="driverId"
                kind="drivers"
                value={driverId}
                savedName={run.driverName ?? ''}
                required={false}
                onChange={setDriverId}
              />
            </Field>
            <Field id="vehicleId" label={text.field('vehicleId')}>
              <ReferencePicker
                id="vehicleId"
                kind="vehicles"
                value={vehicleId}
                savedName={run.vehicleName ?? ''}
                required={false}
                onChange={setVehicleId}
              />
            </Field>
          </div>
          <Field id="reason" label={t('reason')} required hint={t('reasonHint')} error={problem}>
            <Textarea
              maxLength={300}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              {...fieldAria('reason', problem, t('reasonHint'))}
            />
          </Field>
        </div>
        <footer className="border-line flex justify-end gap-2 border-t px-5 py-3.5">
          <Button onClick={onClose}>{t('cancel')}</Button>
          <Button type="submit" variant="primary" busy={change.isPending}>
            {t('save')}
          </Button>
        </footer>
      </form>
    </Sheet>
  );
}
