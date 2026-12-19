'use client';

import { tripLogQuerySchema, tripLogSchema, type TripLog } from '@armoosa/contracts';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Printer } from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Button } from '@/components/button';
import { EmptyState, Notice, Skeleton } from '@/components/feedback';
import { Input, Select } from '@/components/field';
import { Page, Panel } from '@/components/layout';
import { useCompany } from '@/features/auth/session';
import { api } from '@/lib/api-client';
import { useFormat } from '@/lib/format';
import { useErrorText, useFieldErrorText } from '@/lib/use-error-text';
import { LogPaper } from './log-paper';

/** Trips without a payer are a choice too. */
const NO_PAYER = 'none';
/** More names would push the log itself far down. */
const SHOWN_GAPS = 10;

/** The choices of a filter, each once, in the order of the alphabet. */
function optionsOf(pairs: readonly (readonly [string | null, string | null])[]) {
  const names = new Map<string, string>();
  for (const [id, name] of pairs) {
    if (id !== null && name !== null) {
      names.set(id, name);
    }
  }
  return [...names].sort(([, one], [, other]) => one.localeCompare(other));
}

function sheetsOf({ sheets }: TripLog, payer: string, driver: string) {
  return sheets
    .filter(({ driverId }) => driver === '' || driverId === driver)
    .map((sheet) => ({
      ...sheet,
      trips: sheet.trips.filter(({ payerId }) => payer === '' || (payerId ?? NO_PAYER) === payer),
    }))
    .filter(({ trips }) => trips.length > 0);
}

export function TripLogPage() {
  const t = useTranslations('tripLog');
  const records = useTranslations('records');
  const errorText = useErrorText();
  const fieldError = useFieldErrorText();
  const format = useFormat();
  const { can, company, path } = useCompany();
  const [range, setRange] = useState({ from: format.today, to: format.today });
  const [wantedPayer, setPayer] = useState('');
  const [wantedDriver, setDriver] = useState('');

  const parsed = tripLogQuerySchema.safeParse(range);
  const url = path('trip-log');
  const log = useQuery({
    queryKey: [url, parsed.data],
    enabled: parsed.success && can('trips:view'),
    queryFn: () => api.get(`${url}?${new URLSearchParams(parsed.data).toString()}`, tripLogSchema),
    placeholderData: keepPreviousData,
    // Every opening is written to the change history.
    refetchOnWindowFocus: false,
  });
  // The old sheets would not fit to a wrong period.
  const data = parsed.success ? log.data : undefined;

  const everything = data?.sheets.flatMap(({ trips }) => trips) ?? [];
  const payers = optionsOf(
    everything.map(({ payerId, payerName }) =>
      payerId === null ? [NO_PAYER, t('noPayer')] : [payerId, payerName],
    ),
  );
  const drivers = optionsOf(
    (data?.sheets ?? []).map(({ driverId, driverName }) => [driverId, driverName]),
  );
  // Another day can have other payers and drivers.
  const payer = payers.some(([id]) => id === wantedPayer) ? wantedPayer : '';
  const driver = drivers.some(([id]) => id === wantedDriver) ? wantedDriver : '';
  const payerName = payer === '' ? undefined : payers.find(([id]) => id === payer)?.[1];

  const sheets = data === undefined ? [] : sheetsOf(data, payer, driver);
  const shown = sheets.flatMap(({ trips }) => trips);
  const withGaps = shown.filter(({ gaps }) => gaps.length > 0);
  const isMixed = new Set(shown.map(({ payerId }) => payerId)).size > 1;

  // The browser offers the title of the page as the name of the PDF.
  const days = range.from === range.to ? range.from : `${range.from} ${range.to}`;
  const title = [t('title'), days, payerName].filter(Boolean).join(' ');
  useEffect(() => {
    const before = document.title;
    document.title = title;
    return () => {
      document.title = before;
    };
  }, [title]);

  if (!can('trips:view')) {
    return <EmptyState title={records('noAccessTitle')} text={records('noAccessText')} />;
  }

  const filter = (
    label: string,
    all: string,
    value: string,
    options: readonly (readonly [string, string])[],
    onChange: (value: string) => void,
  ) => (
    <Select
      aria-label={label}
      className="max-w-52"
      value={value}
      onChange={(event) => onChange(event.target.value)}
    >
      <option value="">{all}</option>
      {options.map(([id, name]) => (
        <option key={id} value={id}>
          {name}
        </option>
      ))}
    </Select>
  );

  return (
    <>
      <div className="print:hidden">
        <Page
          title={t('title')}
          text={t('text')}
          actions={
            <Button
              variant="primary"
              disabled={sheets.length === 0 || log.isPlaceholderData}
              onClick={() => window.print()}
            >
              <Printer aria-hidden className="size-4" />
              {t('print')}
            </Button>
          }
          toolbar={
            <>
              {(['from', 'to'] as const).map((side) => (
                <Input
                  key={side}
                  type="date"
                  aria-label={t(side)}
                  className="max-w-40"
                  value={range[side]}
                  onChange={({ target: { value } }) =>
                    setRange((known) =>
                      // One day is the usual choice, so it moves as a whole.
                      side === 'from' && known.from === known.to
                        ? { from: value, to: value }
                        : { ...known, [side]: value },
                    )
                  }
                />
              ))}
              {filter(t('payer'), t('allPayers'), payer, payers, setPayer)}
              {filter(t('driver'), t('allDrivers'), driver, drivers, setDriver)}
              {data !== undefined && (
                <p role="status" className="text-muted px-1 tabular-nums">
                  {t('trips', { count: shown.length })}
                </p>
              )}
            </>
          }
        >
          {!parsed.success && (
            <Notice tone="danger">{fieldError(parsed.error.issues[0]?.message)}</Notice>
          )}
          {log.isError && <Notice tone="danger">{errorText(log.error)}</Notice>}
          {isMixed && <p>{t('mixed')}</p>}
          {withGaps.length > 0 && (
            <Notice tone="warning">
              <p className="font-medium">{t('gapsTitle', { count: withGaps.length })}</p>
              <ul className="mt-1.5 flex flex-col gap-1">
                {withGaps.slice(0, SHOWN_GAPS).map(({ id, number, memberName, gaps }) => (
                  <li key={id}>
                    <Link href={`/${company.slug}/trips?open=${id}`} className="underline">
                      {t('tripOf', { number, name: memberName })}
                    </Link>
                    {`: ${gaps.map((gap) => t(`gaps.${gap}`)).join(', ')}`}
                  </li>
                ))}
              </ul>
              {withGaps.length > SHOWN_GAPS && (
                <p className="mt-1">{t('moreGaps', { count: withGaps.length - SHOWN_GAPS })}</p>
              )}
            </Notice>
          )}
          {parsed.success && (log.isPending || sheets.length === 0) && !log.isError && (
            <Panel>
              {log.isPending ? (
                <Skeleton rows={8} />
              ) : (
                <EmptyState title={t('emptyTitle')} text={t('emptyText')} />
              )}
            </Panel>
          )}
        </Page>
      </div>
      {data !== undefined && sheets.length > 0 && (
        <div className="mx-auto flex w-full max-w-7xl flex-col gap-5 px-4 pb-8 md:px-8 print:block print:max-w-none print:p-0">
          {sheets.map((sheet, index) => (
            <LogPaper
              key={sheet.id}
              log={data}
              sheet={sheet}
              place={{ number: index + 1, total: sheets.length }}
              payerName={payerName}
            />
          ))}
        </div>
      )}
    </>
  );
}
