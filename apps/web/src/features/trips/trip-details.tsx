'use client';

import type { OpenedTrip } from '@armoosa/contracts';
import { canEditTrip, isCharged, isFinished, nextSteps, type TripStatus } from '@armoosa/domain';
import { MessageSquare } from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { Button, buttonClasses } from '@/components/button';
import { Badge, Notice } from '@/components/feedback';
import { Field, fieldAria, Input } from '@/components/field';
import { Drawing } from '@/components/drawing';
import { useCompany } from '@/features/auth/session';
import { DispatcherForm } from '@/features/dispatchers/dispatcher-form';
import { useDispatcherNames } from '@/features/dispatchers/queries';
import { ReferencePicker } from '@/features/records/reference-picker';
import { useRecordText } from '@/features/records/use-record-text';
import { ApiError } from '@/lib/api-client';
import { phoneText, useFormat } from '@/lib/format';
import { useErrorText, useFieldErrorText } from '@/lib/use-error-text';
import { CorrectTrip } from './correct-trip';
import { useTripStep } from './queries';
import { companionsOf, placeOf, TripStatusBadge } from './trip-status';

interface TripDetailsProps {
  readonly opened: OpenedTrip;
  readonly startsWithCancel: boolean;
  readonly onEdit: (mode: 'plan' | 'correct') => void;
}

/** Steps that need one more answer before they are saved. */
const ASKS = new Set<TripStatus>(['NO_SHOW', 'CANCELLED', 'SCHEDULED']);

export function TripDetails({
  opened: {
    trip,
    input,
    names,
    needsAuthorization,
    events,
    signatures,
    done,
    driverDispatcherIds,
    canCorrect,
  },
  startsWithCancel,
  onEdit,
}: TripDetailsProps) {
  const t = useTranslations('trips');
  const records = useTranslations('records');
  const dispatchers = useTranslations('dispatchers');
  const text = useRecordText();
  const format = useFormat();
  const errorText = useErrorText();
  const { can, company } = useCompany();
  const step = useTripStep(trip.id);
  const [task, setTask] = useState<'correct' | 'dispatchers' | null>(null);
  const namesOf = useDispatcherNames();
  const ownDispatchers = namesOf(trip.dispatcherIds);
  const driverDispatchers = namesOf(driverDispatcherIds);

  const steps = can('dispatch:edit') ? nextSteps(trip.status) : [];
  const [asking, setAsking] = useState<TripStatus | null>(
    startsWithCancel && steps.includes('CANCELLED') ? 'CANCELLED' : null,
  );
  const companions = companionsOf(trip);
  const planned =
    trip.pickupAt === null || trip.pickupUntil === null
      ? t('noTime')
      : t('window', { from: format.time(trip.pickupAt), to: format.time(trip.pickupUntil) });
  /** The day is shown only when it is not the day of the trip. */
  const realTime = (moment: string | null) =>
    moment &&
    (format.dayTime(moment).startsWith(trip.serviceDate)
      ? format.time(moment)
      : format.moment(moment));
  const reading = (value: number | null) => value && format.number(value);
  // A trip corrected to a no-show keeps its old times, but only in the history.
  const hidesTimes = isFinished(trip.status) && trip.status !== 'COMPLETED';
  const authorization =
    input.authorizationId === null
      ? needsAuthorization && <Badge tone="warning">{records('authorization.none')}</Badge>
      : (names[input.authorizationId] ?? null);
  const rows: [string, ReactNode][] = [
    [text.field('serviceDate'), format.day(trip.serviceDate)],
    // A trip done outside was never planned here. Its real times are below.
    [t('time'), trip.isOutside ? null : planned],
    [text.field('appointmentTime'), trip.appointmentAt && format.time(trip.appointmentAt)],
    [t('from'), placeOf(trip.pickupLabel, trip.pickupAddress)],
    ...trip.stops.map(({ label, address }, index): [string, string] => [
      t('stops.one', { number: index + 1 }),
      placeOf(label, address),
    ]),
    [t('to'), placeOf(trip.dropoffLabel, trip.dropoffAddress)],
    [
      t('level'),
      companions === 0
        ? trip.levelOfService
        : `${trip.levelOfService}. ${t('companions', { count: companions })}`,
    ],
    [t('payer'), trip.payerName],
    [text.field('payerTripNumber'), trip.payerTripNumber],
    [text.field('payerMiles'), trip.payerMiles && format.number(Number(trip.payerMiles))],
    [text.field('authorizationId'), authorization],
    [t('phone'), trip.memberPhone && phoneText(trip.memberPhone)],
    [t('run'), trip.runName ?? (trip.isOutside ? t('outside.short') : t('noRun'))],
    [
      dispatchers('title'),
      ownDispatchers ||
        (driverDispatchers === '' ? null : dispatchers('ofDriver', { names: driverDispatchers })),
    ],
    [text.field('driverId'), done.driverName],
    [text.field('vehicleId'), done.vehicleName],
    [text.field('pickedUpAt'), hidesTimes ? null : realTime(done.pickedUpAt)],
    [text.field('droppedOffAt'), hidesTimes ? null : realTime(done.droppedOffAt)],
    [text.field('pickupOdometer'), hidesTimes ? null : reading(done.pickupOdometer)],
    [text.field('dropoffOdometer'), hidesTimes ? null : reading(done.dropoffOdometer)],
    [text.field('unsignedReason'), hidesTimes ? null : done.unsignedReason],
    [text.field('noShowReasonId'), done.noShowReason],
    [text.field('notes'), input.notes],
  ];

  return (
    <>
      <div className="flex flex-1 flex-col gap-6 overflow-y-auto p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xl font-semibold">{trip.memberName}</p>
          <span className="flex items-center gap-2">
            {trip.isCorrected && <Badge>{t('corrected')}</Badge>}
            <TripStatusBadge status={trip.status} />
            {can('dispatch:view') && (trip.runName !== null || done.driverName !== null) && (
              <Link
                href={`/${company.slug}/messages?trip=${trip.id}`}
                className={buttonClasses('secondary', 'min-h-9 px-3')}
              >
                <MessageSquare aria-hidden className="size-4" />
                {t('chat')}
              </Link>
            )}
          </span>
        </div>
        {trip.memberAlert !== null && <Notice tone="warning">{trip.memberAlert}</Notice>}
        {step.isError && <Notice tone="danger">{errorText(step.error)}</Notice>}
        <dl className="grid gap-x-6 gap-y-2.5 sm:grid-cols-[9rem_1fr]">
          {rows.map(
            ([label, value]) =>
              value !== null &&
              value !== false && (
                <div key={label} className="contents">
                  <dt className="text-muted">{label}</dt>
                  <dd className="mb-1.5 break-words sm:mb-0">{value}</dd>
                </div>
              ),
          )}
        </dl>
        {trip.standingOrderId !== null && can('schedules:view') && (
          <Link
            href={`/${company.slug}/scheduling?open=${trip.standingOrderId}`}
            className="link self-start"
          >
            {t('standingOrder')}
          </Link>
        )}
        {isCharged(trip.status) && can('invoices:view') && (
          <Link href={`/${company.slug}/charges?open=${trip.id}`} className="link self-start">
            {t('charge')}
          </Link>
        )}
        {signatures.map(({ signer, name, drawing, signedAt }) => (
          <figure key={signedAt} className="border-line rounded-lg border p-3">
            <Drawing drawing={drawing} label={t('signatureOf', { name })} className="h-28 w-full" />
            <figcaption className="text-muted text-xs">
              {`${name} (${t(`signers.${signer}`)}), ${format.moment(signedAt)}`}
            </figcaption>
          </figure>
        ))}
        <section>
          <h3 className="mb-2 font-semibold">{t('history')}</h3>
          <ol className="border-line flex flex-col gap-3 border-l-2 pl-4">
            {events.map(({ id, fromStatus, toStatus, note, actorName, at, location }) => (
              <li key={id}>
                <p>
                  {fromStatus === null && t('created')}
                  {fromStatus === toStatus &&
                    (isFinished(toStatus) ? t('detailsCorrected') : t('changed'))}
                  {fromStatus !== null && fromStatus !== toStatus && t(`status.${toStatus}`)}
                  {note !== null && <span className="text-muted">{`: ${note}`}</span>}
                </p>
                <p className="text-muted text-xs">
                  {`${format.moment(at)}, ${actorName}`}
                  {location !== null &&
                    `, ${location.latitude.toFixed(5)} ${location.longitude.toFixed(5)}`}
                </p>
              </li>
            ))}
          </ol>
        </section>
      </div>
      <footer className="border-line border-t px-5 py-3.5">
        {task === 'correct' && <CorrectTrip trip={trip} onDone={() => setTask(null)} />}
        {task === 'dispatchers' && (
          <DispatcherForm
            kind="trips"
            ids={[trip.id]}
            saved={trip.dispatcherIds}
            onDone={() => setTask(null)}
          />
        )}
        {task === null && asking === null && (
          <div className="flex flex-wrap justify-end gap-2">
            {can('trips:edit') && canEditTrip(trip.status) && (
              <Button className="mr-auto" onClick={() => onEdit('plan')}>
                {t('edit')}
              </Button>
            )}
            {can('dispatcherAssignment:edit') && !isFinished(trip.status) && (
              <Button onClick={() => setTask('dispatchers')}>{dispatchers('open')}</Button>
            )}
            {canCorrect && isFinished(trip.status) && (
              <>
                <Button onClick={() => setTask('correct')}>{t('correct.open')}</Button>
                <Button onClick={() => onEdit('correct')}>{t('correct.openDetails')}</Button>
              </>
            )}
            {[...steps].reverse().map((to) => (
              <Button
                key={to}
                variant={to === steps[0] && to !== 'CANCELLED' ? 'primary' : 'secondary'}
                busy={step.isPending}
                onClick={() =>
                  ASKS.has(to) ? setAsking(to) : step.mutate({ from: trip.status, to })
                }
              >
                {t(`step.${to as Exclude<TripStatus, 'WILL_CALL' | 'LATE_CANCEL'>}`)}
              </Button>
            ))}
          </div>
        )}
        {asking !== null && (
          <StepQuestion
            to={asking}
            error={step.error}
            busy={step.isPending}
            onBack={() => {
              step.reset();
              setAsking(null);
            }}
            onConfirm={(answer) =>
              step.mutate(
                { from: trip.status, to: asking, ...answer },
                { onSuccess: () => setAsking(null) },
              )
            }
          />
        )}
      </footer>
    </>
  );
}

interface StepQuestionProps {
  readonly to: TripStatus;
  readonly error: unknown;
  readonly busy: boolean;
  readonly onBack: () => void;
  readonly onConfirm: (answer: {
    pickupTime?: string;
    noShowReasonId?: string;
    note?: string;
  }) => void;
}

function StepQuestion({ to, error, busy, onBack, onConfirm }: StepQuestionProps) {
  const t = useTranslations('trips');
  const text = useRecordText();
  const fieldError = useFieldErrorText();
  const format = useFormat();
  const [value, setValue] = useState(to === 'SCHEDULED' ? format.clock() : '');
  const problems = error instanceof ApiError ? error.fields : {};
  const problem = fieldError(Object.values(problems)[0]);

  const answer = {
    ...(to === 'SCHEDULED' && { pickupTime: value }),
    ...(to === 'NO_SHOW' && { noShowReasonId: value }),
    ...(to === 'CANCELLED' && { note: value }),
  };
  const label = { SCHEDULED: text.field('pickupTime'), NO_SHOW: t('reason') }[to as string];

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        onConfirm(answer);
      }}
    >
      <Field id="answer" label={label ?? t('note')} error={problem}>
        {to === 'NO_SHOW' ? (
          <ReferencePicker
            {...fieldAria('answer', problem)}
            kind="noShowReasons"
            value={value}
            savedName=""
            required
            onChange={setValue}
          />
        ) : (
          <Input
            type={to === 'SCHEDULED' ? 'time' : 'text'}
            autoFocus
            maxLength={300}
            value={value}
            onChange={(event) => setValue(event.target.value)}
            {...fieldAria('answer', problem)}
          />
        )}
      </Field>
      <div className="flex justify-end gap-2">
        <Button onClick={onBack}>{t('back')}</Button>
        <Button type="submit" variant={to === 'SCHEDULED' ? 'primary' : 'danger'} busy={busy}>
          {t(`step.${to as 'CANCELLED'}`)}
        </Button>
      </div>
    </form>
  );
}
