'use client';

import { fieldProblems, saveChargeSchema, type OpenedCharge } from '@armoosa/contracts';
import { calculateCharge, type ChargeLine } from '@armoosa/domain';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useState } from 'react';
import { Button } from '@/components/button';
import { Notice, Skeleton } from '@/components/feedback';
import { Checkbox, Field, fieldAria, Input } from '@/components/field';
import { Question } from '@/components/question';
import { Sheet } from '@/components/sheet';
import { useCompany } from '@/features/auth/session';
import { placeOf, TripStatusBadge } from '@/features/trips/trip-status';
import { ApiError } from '@/lib/api-client';
import { toDecimal, useFormat } from '@/lib/format';
import { useErrorText, useFieldErrorText } from '@/lib/use-error-text';
import { ApprovalBox } from './approval-box';
import { useOpenedCharge, useSaveCharge } from './queries';

interface ChargeSheetProps {
  readonly tripId: string;
  readonly onClose: () => void;
  /** Opens the next trip without a price. */
  readonly onNext?: () => void;
}

export function ChargeSheet({ tripId, onClose, onNext }: ChargeSheetProps) {
  const t = useTranslations('charges');
  const trips = useTranslations('trips');
  const errorText = useErrorText();
  const opened = useOpenedCharge(tripId);
  const [dirty, setDirty] = useState(false);
  const [asksToDiscard, setAsksToDiscard] = useState(false);
  const title = opened.data === undefined ? '' : String(opened.data.trip.number);

  return (
    <Sheet
      title={t('one', { number: title })}
      closeLabel={trips('close')}
      onClose={() => (dirty ? setAsksToDiscard(true) : onClose())}
    >
      {opened.isError && (
        <div className="p-5">
          <Notice tone="danger">{errorText(opened.error)}</Notice>
        </div>
      )}
      {opened.isPending && <Skeleton rows={8} />}
      {opened.data !== undefined && (
        <ChargeForm
          opened={opened.data}
          onClose={onClose}
          onNext={onNext}
          onDirtyChange={setDirty}
          asksToDiscard={asksToDiscard}
          onKeepEditing={() => setAsksToDiscard(false)}
        />
      )}
    </Sheet>
  );
}

interface ChargeFormProps {
  readonly opened: OpenedCharge;
  readonly onClose: () => void;
  readonly onNext: (() => void) | undefined;
  readonly onDirtyChange: (dirty: boolean) => void;
  readonly asksToDiscard: boolean;
  readonly onKeepEditing: () => void;
}

/** Without the zeros that nobody types: `6.20` is `6.2`, and `0.00` is empty. */
export const toTyped = (value: string | null | undefined) =>
  value == null || Number(value) === 0 ? '' : String(Number(value));

function ChargeForm({
  opened,
  onClose,
  onNext,
  onDirtyChange,
  asksToDiscard,
  onKeepEditing,
}: ChargeFormProps) {
  const t = useTranslations('charges');
  const records = useTranslations('records');
  const errorText = useErrorText();
  const fieldError = useFieldErrorText();
  const format = useFormat();
  const { can, company } = useCompany();
  const { trip, charge, rates, newRates, notBilledReason, problem, suggestion, invoice, claim } =
    opened;
  const save = useSaveCharge(trip.id);

  const [loadedMiles, setLoadedMiles] = useState(
    toTyped(charge?.loadedMiles ?? suggestion.loadedMiles),
  );
  const [deadheadMiles, setDeadheadMiles] = useState(toTyped(charge?.deadheadMiles));
  const [waitMinutes, setWaitMinutes] = useState(
    toTyped(String(charge?.waitMinutes ?? suggestion.waitMinutes ?? 0)),
  );
  const [useNewRates, setUseNewRates] = useState(false);

  const driven = trip.status === 'COMPLETED';
  const canSave =
    can('invoices:edit') && rates !== null && invoice?.isLocked !== true && claim === null;
  const prices = useNewRates && newRates !== null ? newRates : rates;
  const parsed = saveChargeSchema.omit({ expectedTotal: true }).safeParse({
    loadedMiles: toDecimal(loadedMiles),
    deadheadMiles: toDecimal(deadheadMiles),
    waitMinutes: Number(toDecimal(waitMinutes)),
    useNewRates,
  });
  const input = parsed.data;
  const calculated =
    prices === null || input === undefined
      ? null
      : calculateCharge(
          {
            ...input,
            status: trip.status,
            escorts: trip.escorts,
            noShowProblem: notBilledReason === 'cancelled' ? null : notBilledReason,
          },
          prices,
        );
  // Who only reads sees exactly what was saved.
  const shown = canSave ? calculated : charge;

  const problems = {
    ...(save.error instanceof ApiError ? save.error.fields : {}),
    ...(parsed.success ? {} : fieldProblems(parsed.error.issues)),
  };
  const submit = (onDone: () => void) => {
    if (input !== undefined && calculated !== null) {
      save.mutate(
        { ...input, expectedTotal: calculated.total },
        {
          onSuccess: () => {
            onDirtyChange(false);
            onDone();
          },
        },
      );
    }
  };
  const number = (
    name: 'loadedMiles' | 'deadheadMiles' | 'waitMinutes',
    value: string,
    onChange: (value: string) => void,
    hint?: string,
  ) => {
    const error = fieldError(problems[name]);
    return (
      <Field
        id={name}
        label={t(`fields.${name}`)}
        error={error}
        hint={hint}
        required={name === 'loadedMiles' && Number(prices?.perLoadedMile) > 0}
      >
        <Input
          inputMode="decimal"
          // The miles are the only thing to type for most trips. Enter then opens the next one.
          autoFocus={name === 'loadedMiles'}
          autoComplete="off"
          disabled={!canSave}
          value={value}
          onChange={(event) => {
            onChange(event.target.value);
            onDirtyChange(true);
            save.reset();
          }}
          {...fieldAria(name, error, hint)}
        />
      </Field>
    );
  };
  const rows: [string, string | null][] = [
    [t('day'), format.day(trip.serviceDate)],
    [t('from'), placeOf(trip.pickupLabel, trip.pickupAddress)],
    ...trip.stops.map(({ label, address }): [string, string] => [
      t('stop'),
      placeOf(label, address),
    ]),
    [t('to'), placeOf(trip.dropoffLabel, trip.dropoffAddress)],
    [
      t('ride'),
      driven && opened.pickedUpAt !== null && opened.droppedOffAt !== null
        ? t('rideTimes', {
            from: format.time(opened.pickedUpAt),
            to: format.time(opened.droppedOffAt),
          })
        : null,
    ],
    [t('reason'), trip.status === 'NO_SHOW' ? opened.noShowReason : null],
    [t('payer'), trip.payerName],
    [t('rate'), opened.rateName],
  ];

  return (
    <form
      noValidate
      className="flex min-h-0 flex-1 flex-col"
      onSubmit={(event) => {
        event.preventDefault();
        submit(onNext ?? onClose);
      }}
    >
      <div className="flex flex-1 flex-col gap-6 overflow-y-auto p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xl font-semibold">{trip.memberName}</p>
          <TripStatusBadge status={trip.status} />
        </div>
        {save.isError && <Notice tone="danger">{errorText(save.error)}</Notice>}
        {charge?.isOutdated === true && (
          <Notice tone="warning">{t('outdated', { amount: format.money(charge.total) })}</Notice>
        )}
        {invoice !== null && (
          <Notice>
            {t(invoice.isLocked ? 'invoiced' : 'inDraft')}{' '}
            <Link href={`/${company.slug}/invoices/${invoice.id}`} className="link">
              {invoice.number ?? t('openDraft')}
            </Link>
          </Notice>
        )}
        {claim !== null && (
          <Notice>
            {t('claimed')}{' '}
            <Link href={`/${company.slug}/claims/${claim.batchId}`} className="link">
              {claim.number}
            </Link>
          </Notice>
        )}
        {problem !== null && (
          <Notice tone="warning">
            {t(`problem.${problem}`)}{' '}
            <Link
              href={
                problem === 'no_payer'
                  ? `/${company.slug}/trips?open=${trip.id}`
                  : `/${company.slug}/payers`
              }
              className="link"
            >
              {t(`problemLink.${problem}`)}
            </Link>
          </Notice>
        )}
        {notBilledReason !== null && (
          <Notice tone="warning">{t(`notBilledReason.${notBilledReason}`)}</Notice>
        )}
        <ApprovalBox opened={opened} />
        <dl className="grid gap-x-6 gap-y-2.5 sm:grid-cols-[9rem_1fr]">
          {rows.map(
            ([label, value], index) =>
              value !== null && (
                <div key={index} className="contents">
                  <dt className="text-muted">{label}</dt>
                  <dd className="mb-1.5 break-words sm:mb-0">{value}</dd>
                </div>
              ),
          )}
        </dl>
        {driven && prices !== null && (
          <div className="grid gap-4 sm:grid-cols-3">
            {number(
              'loadedMiles',
              loadedMiles,
              setLoadedMiles,
              charge !== null || suggestion.loadedMiles === null
                ? undefined
                : suggestion.milesFrom === null
                  ? t('milesOfPayer')
                  : t('milesFrom', { day: format.day(suggestion.milesFrom) }),
            )}
            {number('deadheadMiles', deadheadMiles, setDeadheadMiles)}
            {number(
              'waitMinutes',
              waitMinutes,
              setWaitMinutes,
              t('freeWait', { count: prices.freeWaitMinutes }),
            )}
          </div>
        )}
        {newRates !== null && canSave && (
          <Checkbox
            label={t('useNewRates')}
            checked={useNewRates}
            onChange={(event) => {
              setUseNewRates(event.target.checked);
              onDirtyChange(true);
            }}
          />
        )}
        {shown != null && <PriceLines lines={shown.lines} total={shown.total} />}
        {charge !== null && (
          <p className="text-muted text-xs">
            {t('saved', { time: format.moment(charge.savedAt), name: charge.savedBy })}
          </p>
        )}
      </div>
      <footer className="border-line flex flex-wrap justify-end gap-2 border-t px-5 py-3.5">
        {asksToDiscard ? (
          <Question text={records('discardQuestion')}>
            <Button onClick={onKeepEditing}>{records('keepEditing')}</Button>
            <Button variant="danger" onClick={onClose}>
              {records('discard')}
            </Button>
          </Question>
        ) : (
          <>
            {(!canSave || onNext === undefined) && <Button onClick={onClose}>{t('close')}</Button>}
            {canSave && onNext !== undefined && (
              <Button
                busy={save.isPending}
                disabled={calculated === null}
                onClick={() => submit(onClose)}
              >
                {t('save')}
              </Button>
            )}
            {canSave && (
              <Button
                type="submit"
                variant="primary"
                busy={save.isPending}
                disabled={calculated === null}
              >
                {t(onNext === undefined ? 'save' : 'saveAndNext')}
              </Button>
            )}
          </>
        )}
      </footer>
    </form>
  );
}

function PriceLines({ lines, total }: { lines: readonly ChargeLine[]; total: string }) {
  const t = useTranslations('charges');
  const format = useFormat();
  return (
    <table className="w-full text-left tabular-nums">
      <caption className="mb-2 text-left font-semibold">{t('price')}</caption>
      <tbody>
        {lines.map(({ type, code, units, rate, amount }) => (
          <tr key={type} className="border-line border-t">
            <th scope="row" className="py-2 pr-3 font-normal">
              {t(`lines.${type}`)}
              {code !== null && <span className="text-muted">{` · ${code}`}</span>}
            </th>
            <td className="text-muted py-2 pr-3 text-right whitespace-nowrap">
              {Number(units) !== 1 && `${format.number(Number(units))} × ${format.money(rate)}`}
            </td>
            <td className="py-2 text-right whitespace-nowrap">{format.money(amount)}</td>
          </tr>
        ))}
        <tr className="border-ink border-t-2 text-base font-semibold">
          <th scope="row" className="py-2.5">
            {t('total')}
          </th>
          <td />
          <td className="py-2.5 text-right">{format.money(total)}</td>
        </tr>
      </tbody>
    </table>
  );
}
