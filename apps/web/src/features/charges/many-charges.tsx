import { MAX_CHARGES_AT_ONCE, saveChargeSchema, type ReadyCharges } from '@armoosa/contracts';
import { calculateCharge, fromHundredths, toHundredths } from '@armoosa/domain';
import { useTranslations } from 'next-intl';
import { useRef, useState, type KeyboardEvent } from 'react';
import { Button } from '@/components/button';
import { classes } from '@/components/classes';
import { Badge, EmptyState, Notice, Skeleton } from '@/components/feedback';
import { Input } from '@/components/field';
import { Question } from '@/components/question';
import { Sheet } from '@/components/sheet';
import { placeOf, TripStatusBadge } from '@/features/trips/trip-status';
import { toDecimal, useFormat } from '@/lib/format';
import { useErrorText } from '@/lib/use-error-text';
import { toTyped } from './charge-sheet';
import { useReadyCharges, useSaveCharges } from './queries';

type ReadyTrip = ReadyCharges['items'][number];
/** What the person has changed for one trip. Until then the suggestion counts. */
interface Typed {
  readonly miles?: string;
  readonly wait?: string;
  readonly isOff?: boolean;
}

function priceOf({ trip, rates, notBilledReason, suggestion }: ReadyTrip, typed: Typed) {
  const miles = typed.miles ?? toTyped(suggestion.loadedMiles);
  const wait = typed.wait ?? toTyped(String(suggestion.waitMinutes ?? 0));
  const input = saveChargeSchema.pick({ loadedMiles: true, waitMinutes: true }).safeParse({
    loadedMiles: toDecimal(miles),
    waitMinutes: Number(toDecimal(wait)),
  });
  const needsMiles = trip.status === 'COMPLETED' && Number(rates.perLoadedMile) > 0;
  const isEmpty = needsMiles && Number(toDecimal(miles)) === 0;
  const total =
    !input.success || isEmpty
      ? null
      : calculateCharge(
          {
            ...input.data,
            deadheadMiles: '0',
            status: trip.status,
            escorts: trip.escorts,
            noShowProblem: notBilledReason === 'cancelled' ? null : notBilledReason,
          },
          rates,
        ).total;
  return { miles, wait, needsMiles, input: input.data, total, isWrong: !input.success };
}

interface ManyChargesProps {
  readonly filter: Readonly<Record<'from' | 'to' | 'search', string>>;
  readonly onClose: () => void;
}

/** Prices for many finished trips on one page. Usually only some miles have to be typed. */
export function ManyCharges({ filter, onClose }: ManyChargesProps) {
  const t = useTranslations('charges');
  const records = useTranslations('records');
  const errorText = useErrorText();
  const format = useFormat();
  const ready = useReadyCharges(filter);
  const save = useSaveCharges();
  const [typed, setTyped] = useState<Readonly<Record<string, Typed>>>({});
  const [asksToDiscard, setAsksToDiscard] = useState(false);
  const list = useRef<HTMLUListElement>(null);

  const { items = [], others = 0, later = 0 } = ready.data ?? {};
  const rows = items.map((item) => ({ item, ...priceOf(item, typed[item.trip.id] ?? {}) }));
  const chosen = rows.flatMap(({ item, input, total }) =>
    input === undefined || total === null || typed[item.trip.id]?.isOff === true
      ? []
      : [{ tripId: item.trip.id, ...input, expectedTotal: total }],
  );
  const sum = fromHundredths(
    chosen.reduce((all, { expectedTotal }) => all + toHundredths(expectedTotal), 0n),
  );
  const isDirty = rows.some(({ item }) => typed[item.trip.id] !== undefined);
  const change = (tripId: string, value: Typed) => {
    save.reset();
    setTyped((before) => ({ ...before, [tripId]: { ...before[tripId], ...value } }));
  };
  /** Enter goes to the next trip, like in a table of Excel. */
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      const inputs = [...(list.current?.querySelectorAll<HTMLInputElement>('[data-miles]') ?? [])];
      const next = inputs[inputs.indexOf(event.currentTarget) + 1];
      next?.focus();
      next?.select();
    }
  };

  return (
    <Sheet
      title={t('many.title')}
      closeLabel={t('close')}
      onClose={() => (isDirty ? setAsksToDiscard(true) : onClose())}
    >
      <div className="flex flex-1 flex-col gap-4 overflow-y-auto p-5">
        {ready.isError && <Notice tone="danger">{errorText(ready.error)}</Notice>}
        {save.isError && <Notice tone="danger">{errorText(save.error)}</Notice>}
        {save.isSuccess && (
          <Notice tone="good">{t('many.saved', { count: save.variables.length })}</Notice>
        )}
        {ready.isPending && <Skeleton rows={8} />}
        {ready.isSuccess && items.length === 0 && (
          <EmptyState title={t('many.emptyTitle')} text={t('many.emptyText')} />
        )}
        {items.length > 0 && <p className="text-muted">{t('many.text')}</p>}
        {others > 0 && <p>{t('many.others', { count: others })}</p>}
        {later > 0 && <p>{t('many.later', { shown: MAX_CHARGES_AT_ONCE, count: later })}</p>}
        {items.length > 0 && (
          <ul ref={list} className="border-line divide-line divide-y rounded-lg border">
            {rows.map(({ item, miles, wait, needsMiles, total, isWrong }) => {
              const { trip, rates, suggestion, notBilledReason } = item;
              const { id } = trip;
              const isOff = typed[id]?.isOff === true;
              const name = `${trip.memberName}, ${format.day(trip.serviceDate)}`;
              const source =
                typed[id]?.miles !== undefined || suggestion.loadedMiles === null
                  ? null
                  : suggestion.milesFrom === null
                    ? t('milesOfPayer')
                    : t('milesFrom', { day: format.day(suggestion.milesFrom) });
              return (
                <li key={id} className="flex gap-3 p-3">
                  <input
                    type="checkbox"
                    className="accent-accent mt-1 size-4 shrink-0"
                    aria-label={t('many.choose', { name })}
                    checked={!isOff && total !== null}
                    disabled={total === null}
                    onChange={({ target }) => change(id, { isOff: !target.checked })}
                  />
                  <div className={classes('min-w-0 flex-1', isOff && 'opacity-60')}>
                    <div className="flex flex-wrap items-baseline justify-between gap-x-4">
                      <p className="font-medium">
                        {trip.memberName}{' '}
                        {trip.status !== 'COMPLETED' && <TripStatusBadge status={trip.status} />}
                      </p>
                      <p className="font-medium tabular-nums">
                        {total === null ? (
                          <Badge tone="warning">
                            {t(isWrong ? 'many.wrong' : 'many.milesMissing')}
                          </Badge>
                        ) : notBilledReason !== null ? (
                          t('notBilled')
                        ) : (
                          format.money(total)
                        )}
                      </p>
                    </div>
                    <p className="text-muted text-xs">
                      {[
                        format.day(trip.serviceDate),
                        trip.payerName,
                        trip.levelOfService,
                        trip.payerTripNumber,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                    <p className="text-muted text-xs break-words">
                      {[
                        placeOf(trip.pickupLabel, trip.pickupAddress),
                        ...trip.stops.map(({ label, address }) => placeOf(label, address)),
                        placeOf(trip.dropoffLabel, trip.dropoffAddress),
                      ].join(' → ')}
                    </p>
                    {needsMiles && (
                      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
                        <label className="flex items-center gap-2">
                          {t('miles')}
                          <span className="w-24">
                            <Input
                              data-miles
                              inputMode="decimal"
                              autoComplete="off"
                              aria-label={t('many.milesOf', { name })}
                              value={miles}
                              onKeyDown={onKeyDown}
                              onChange={({ target }) => change(id, { miles: target.value })}
                            />
                          </span>
                        </label>
                        {Number(rates.perWaitMinute) > 0 && (
                          <label className="flex items-center gap-2">
                            {t('fields.waitMinutes')}
                            <span className="w-20">
                              <Input
                                inputMode="numeric"
                                autoComplete="off"
                                aria-label={t('many.waitOf', { name })}
                                value={wait}
                                onChange={({ target }) => change(id, { wait: target.value })}
                              />
                            </span>
                          </label>
                        )}
                        {source !== null && <span className="text-muted text-xs">{source}</span>}
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      <footer className="border-line flex flex-wrap items-center justify-end gap-2 border-t px-5 py-3.5">
        {asksToDiscard ? (
          <Question text={records('discardQuestion')}>
            <Button onClick={() => setAsksToDiscard(false)}>{records('keepEditing')}</Button>
            <Button variant="danger" onClick={onClose}>
              {records('discard')}
            </Button>
          </Question>
        ) : (
          <>
            <p role="status" className="mr-auto font-medium tabular-nums">
              {items.length > 0 && t('sum', { amount: format.money(sum) })}
            </p>
            <Button onClick={onClose}>{t('close')}</Button>
            {(items.length > 0 || ready.isPending) && (
              <Button
                variant="primary"
                busy={save.isPending || (save.isSuccess && ready.isFetching)}
                disabled={chosen.length === 0}
                onClick={() => save.mutate(chosen, { onSuccess: () => setTyped({}) })}
              >
                {t('many.save', { count: chosen.length })}
              </Button>
            )}
          </>
        )}
      </footer>
    </Sheet>
  );
}
