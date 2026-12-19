'use client';

import { claimPreviewQuerySchema, type ClaimPreview } from '@armoosa/contracts';
import { missingForClaims, type ClaimTripProblem } from '@armoosa/domain';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Controller, useWatch } from 'react-hook-form';
import { Button } from '@/components/button';
import { EmptyState, Notice } from '@/components/feedback';
import { Field, fieldAria, Input } from '@/components/field';
import { Page, Panel } from '@/components/layout';
import { useCompany } from '@/features/auth/session';
import { ReferencePicker } from '@/features/records/reference-picker';
import { lastMonth, useFormat } from '@/lib/format';
import { useErrorText, useFieldErrorText } from '@/lib/use-error-text';
import { useZodForm } from '@/lib/use-zod-form';
import { ClaimTabs, SetupIncomplete } from './claim-tabs';
import { useClaimPreview, useClaimSetup, useCreateClaims } from './queries';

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

export function NewClaimsPage() {
  const t = useTranslations('claims');
  const records = useTranslations('records');
  const { can } = useCompany();

  if (!can('claims:edit')) {
    return <EmptyState title={records('noAccessTitle')} text={records('noAccessText')} />;
  }
  return (
    <Page title={t('tabs.new')} text={t('text')} tabs={<ClaimTabs current="new" />}>
      <NewClaims />
    </Page>
  );
}

function NewClaims() {
  const t = useTranslations('claims');
  const errorText = useErrorText();
  const fieldError = useFieldErrorText();
  const format = useFormat();
  const router = useRouter();
  const { company } = useCompany();
  const create = useCreateClaims();
  const setup = useClaimSetup();
  const isSetUp = setup.data !== undefined && missingForClaims(setup.data).length === 0;
  const { register, control, handleSubmit, formState, showApiProblems } = useZodForm({
    schema: claimPreviewQuerySchema,
    defaultValues: { payerId: '', ...lastMonth(format.today) },
  });
  const [payerId, from, to] = useWatch({ control, name: ['payerId', 'from', 'to'] });
  const preview = useClaimPreview(claimPreviewQuerySchema.safeParse({ payerId, from, to }).data);
  const found = preview.data;
  const problem = (name: 'payerId' | 'from' | 'to') => fieldError(formState.errors[name]?.message);

  return (
    <>
      {setup.data !== undefined && !isSetUp && <SetupIncomplete />}
      <Panel>
        <form
          noValidate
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
          <div className="flex flex-col gap-5 p-5">
            {create.isError && <Notice tone="danger">{errorText(create.error)}</Notice>}
            <div className="grid items-start gap-4 md:grid-cols-[2fr_1fr_1fr]">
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
            <Button
              type="submit"
              variant="primary"
              busy={create.isPending}
              disabled={
                !isSetUp ||
                found === undefined ||
                found.claims === 0 ||
                found.payerProblems.length > 0
              }
            >
              {t(found?.isTest === true ? 'createTest' : 'create')}
            </Button>
          </footer>
        </form>
      </Panel>
    </>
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
