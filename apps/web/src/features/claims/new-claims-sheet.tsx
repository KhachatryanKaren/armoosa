'use client';

import { claimPreviewQuerySchema, type ClaimPreview } from '@armoosa/contracts';
import type { ClaimTripProblem } from '@armoosa/domain';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Controller, useWatch } from 'react-hook-form';
import { Button } from '@/components/button';
import { Notice } from '@/components/feedback';
import { Field, fieldAria, Input } from '@/components/field';
import { Sheet } from '@/components/sheet';
import { useCompany } from '@/features/auth/session';
import { ReferencePicker } from '@/features/records/reference-picker';
import { lastMonth, useFormat } from '@/lib/format';
import { useErrorText, useFieldErrorText } from '@/lib/use-error-text';
import { useZodForm } from '@/lib/use-zod-form';
import { useClaimPreview, useCreateClaims } from './queries';

type NotReadyTrip = ClaimPreview['notReadyTrips'][number];

/** Where a problem can be solved. */
function placeOf(problem: ClaimTripProblem, { tripId, memberId }: NotReadyTrip): string {
  switch (problem) {
    case 'no_price':
    case 'price_check':
    case 'correction':
    case 'ambulance_miles':
      return `charges?open=${tripId}`;
    case 'cancellation':
      return 'claims';
    case 'member_name':
    case 'birth_date':
    case 'member_number':
    case 'member_address':
      return `members?open=${memberId}`;
    case 'authorization':
    case 'pickup_address':
    case 'dropoff_address':
    case 'pickup_time':
      return `trips?open=${tripId}`;
    case 'diagnosis':
    case 'referrer':
    case 'ambulance_reason':
      return 'authorizations';
    case 'pickup_letter':
    case 'dropoff_letter':
      return 'facilities';
    default:
      return 'payers';
  }
}

export function NewClaimsSheet({ onClose }: { onClose: () => void }) {
  const t = useTranslations('claims');
  const errorText = useErrorText();
  const fieldError = useFieldErrorText();
  const format = useFormat();
  const router = useRouter();
  const { company } = useCompany();
  const create = useCreateClaims();
  const { register, control, handleSubmit, formState, showApiProblems } = useZodForm({
    schema: claimPreviewQuerySchema,
    defaultValues: { payerId: '', ...lastMonth(format.today) },
  });
  const [payerId, from, to] = useWatch({ control, name: ['payerId', 'from', 'to'] });
  const preview = useClaimPreview(claimPreviewQuerySchema.safeParse({ payerId, from, to }).data);
  const found = preview.data;
  const problem = (name: 'payerId' | 'from' | 'to') => fieldError(formState.errors[name]?.message);

  return (
    <Sheet title={t('new')} closeLabel={t('close')} onClose={onClose}>
      <form
        noValidate
        className="flex min-h-0 flex-1 flex-col"
        onSubmit={(event) =>
          void handleSubmit((input) => {
            if (found !== undefined) {
              create.mutate(
                { ...input, expectedTotal: found.total, isTest: found.isTest },
                {
                  onSuccess: ({ id }) => router.push(`/${company.slug}/claims/${id}`),
                  onError: showApiProblems,
                },
              );
            }
          })(event)
        }
      >
        <div className="flex flex-1 flex-col gap-5 overflow-y-auto p-5">
          {create.isError && <Notice tone="danger">{errorText(create.error)}</Notice>}
          <Field id="payerId" label={t('payer')} required error={problem('payerId')}>
            <Controller
              name="payerId"
              control={control}
              render={({ field }) => (
                <ReferencePicker
                  {...fieldAria('payerId', problem('payerId'))}
                  kind="payers"
                  value={field.value}
                  savedName=""
                  required
                  onChange={field.onChange}
                />
              )}
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="from" label={t('from')} required error={problem('from')}>
              <Input type="date" {...fieldAria('from', problem('from'))} {...register('from')} />
            </Field>
            <Field id="to" label={t('to')} required error={problem('to')}>
              <Input type="date" {...fieldAria('to', problem('to'))} {...register('to')} />
            </Field>
          </div>
          {preview.isError && <Notice tone="danger">{errorText(preview.error)}</Notice>}
          {found !== undefined && <Found found={found} />}
        </div>
        <footer className="border-line flex justify-end gap-2 border-t px-5 py-3.5">
          <Button onClick={onClose}>{t('close')}</Button>
          <Button
            type="submit"
            variant="primary"
            busy={create.isPending}
            disabled={found === undefined || found.claims === 0 || found.payerProblems.length > 0}
          >
            {t(found?.isTest === true ? 'createTest' : 'create')}
          </Button>
        </footer>
      </form>
    </Sheet>
  );
}

function Found({ found }: { found: ClaimPreview }) {
  const t = useTranslations('claims');
  const format = useFormat();
  const { company } = useCompany();
  const [payerProblem] = found.payerProblems;

  if (payerProblem !== undefined) {
    return (
      <Notice tone="warning">
        {t(`payerProblem.${payerProblem}`)}{' '}
        <Link href={`/${company.slug}/payers`} className="link">
          {t('openPayers')}
        </Link>
      </Notice>
    );
  }
  return (
    <>
      <Notice tone={found.claims > 0 ? 'good' : 'neutral'}>
        {t('preview', {
          trips: found.trips,
          claims: found.claims,
          amount: format.money(found.total),
        })}
      </Notice>
      {found.isTest && found.claims > 0 && <Notice>{t('testText')}</Notice>}
      {found.notReady > 0 && (
        <>
          <Notice tone="warning">
            {t('notReady', { count: found.notReady })}
            {found.notReady > found.notReadyTrips.length &&
              ` ${t('notReadyFirst', { count: found.notReadyTrips.length })}`}
          </Notice>
          <ul className="-mt-2">
            {found.notReadyTrips.map((trip) => (
              <li key={trip.tripId} className="border-line border-t py-2.5 first:border-t-0">
                <p>
                  <span className="font-medium">
                    {t('tripOf', { number: String(trip.tripNumber), name: trip.memberName })}
                  </span>{' '}
                  <span className="text-muted">{format.day(trip.serviceDate)}</span>
                </p>
                <ul className="mt-0.5 flex flex-wrap gap-x-4 gap-y-1">
                  {trip.problems.map((problem) => (
                    <li key={problem}>
                      <Link
                        href={`/${company.slug}/${placeOf(problem, trip)}`}
                        prefetch={false}
                        className="link"
                      >
                        {t(`problem.${problem}`)}
                      </Link>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}
