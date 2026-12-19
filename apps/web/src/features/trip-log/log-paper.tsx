import type { LogSheet, LogTrip, TripLog } from '@armoosa/contracts';
import { isCancelled, odometerMiles, type LogGap } from '@armoosa/domain';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { classes } from '@/components/classes';
import { Drawing } from '@/components/drawing';
import { Badge } from '@/components/feedback';
import { placeOf } from '@/features/trips/trip-status';
import { phoneText, useFormat } from '@/lib/format';

/** How much of the VIN payers ask for. */
const VIN_END = 6;

interface LogPaperProps {
  readonly log: TripLog;
  readonly sheet: LogSheet;
  readonly place: { readonly number: number; readonly total: number };
  /** Set when the log shows the trips of one payer only. */
  readonly payerName: string | undefined;
}

/** One sheet of the log as it is printed. What is not known yet stays empty for handwriting. */
export function LogPaper({ log, sheet, place, payerName }: LogPaperProps) {
  const t = useTranslations('tripLog');
  const format = useFormat();
  const { company } = log;
  const { vehicle, shift, trips } = sheet;

  const hasOdometers =
    log.asksOdometer ||
    trips.some(
      ({ pickupOdometer, dropoffOdometer }) => pickupOdometer !== null || dropoffOdometer !== null,
    );
  const reading = (value: number | null | undefined) =>
    value == null ? null : format.number(value);
  const isMissing = (gap: LogGap) => trips.some(({ gaps }) => gaps.includes(gap));
  const contact = [
    company.phone && phoneText(company.phone),
    company.npi && t('npi', { number: company.npi }),
  ].filter(Boolean);

  const facts: [string, ReactNode][] = [
    [t('date'), format.day(sheet.serviceDate)],
    [t('run'), sheet.runName ?? t('noRun')],
    [t('driver'), sheet.driverName ?? <Unknown isMissing={isMissing('driver')} />],
    [
      t('vehicle'),
      vehicle === null ? (
        <Unknown isMissing={isMissing('vehicle')} />
      ) : (
        [vehicle.number, vehicle.plate].filter(Boolean).join(', ')
      ),
    ],
    ...(vehicle?.vin == null
      ? []
      : [[t('vin'), vehicle.vin.slice(-VIN_END)] as [string, ReactNode]]),
    ...(payerName === undefined ? [] : [[t('payer'), payerName] as [string, ReactNode]]),
    [t('startOdometer'), reading(shift?.startOdometer) ?? <Blank />],
    [t('endOdometer'), reading(shift?.endOdometer) ?? <Blank />],
  ];
  const heads = [
    t('trip'),
    t('passenger'),
    t('places'),
    t('planned'),
    t('arrived'),
    t('pickedUp'),
    ...(hasOdometers ? [t('odometer')] : []),
    t('droppedOff'),
    ...(hasOdometers ? [t('odometer')] : []),
    t('miles'),
    t('signature'),
  ];

  return (
    <article
      className={classes(
        'log-sheet border-line bg-surface overflow-x-auto rounded-lg border p-5 print:overflow-visible print:rounded-none print:border-0 print:p-0',
        place.number > 1 && 'break-before-page',
      )}
    >
      <div className="min-w-[62rem] print:min-w-0">
        <header className="flex justify-between gap-8">
          <div>
            <p className="text-lg font-semibold">{company.name}</p>
            <p className="whitespace-pre-line">{company.address}</p>
            {contact.map((line) => (
              <p key={line}>{line}</p>
            ))}
          </div>
          <dl className="grid grid-cols-[auto_minmax(6rem,auto)_auto_minmax(6rem,auto)] content-start gap-x-4 gap-y-1">
            {facts.map(([label, value]) => (
              <div key={label} className="contents">
                <dt className="text-muted">{label}</dt>
                <dd className="font-medium tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>
        </header>
        <table className="mt-4 w-full text-left text-xs">
          <caption className="sr-only">{t('title')}</caption>
          <thead>
            <tr className="border-ink border-b align-bottom">
              {heads.map((head, index) => (
                <th key={index} scope="col" className="py-1.5 pr-2.5 font-semibold last:pr-0">
                  {head}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {trips.map((trip) => (
              <LogRow
                key={trip.id}
                trip={trip}
                day={sheet.serviceDate}
                hasOdometers={hasOdometers}
                showsPayer={payerName === undefined}
              />
            ))}
          </tbody>
          {/* Repeated on every printed page, so a loose page still says where it belongs. */}
          <tfoot>
            <tr>
              <td colSpan={heads.length} className="text-muted pt-2">
                {[
                  t('sheet', place),
                  format.day(sheet.serviceDate),
                  sheet.runName,
                  sheet.driverName,
                  vehicle?.number,
                ]
                  .filter(Boolean)
                  .join(', ')}
              </td>
            </tr>
          </tfoot>
        </table>
        <footer className="mt-5 break-inside-avoid">
          <p>{t('statement')}</p>
          <div className="mt-2 grid grid-cols-3 items-end gap-x-8 gap-y-3">
            <SignatureLine label={t('driverSignature', { name: sheet.driverName ?? '' })}>
              {shift?.signature != null && (
                <Drawing
                  drawing={shift.signature}
                  label={t('driverSignature', { name: sheet.driverName ?? '' })}
                  className="h-12 max-w-full"
                />
              )}
            </SignatureLine>
            {Array.from({ length: sheet.attendants }, (_, index) => (
              <SignatureLine key={index} label={t('attendantSignature')} />
            ))}
            <SignatureLine label={t('officeSignature')} />
          </div>
        </footer>
      </div>
    </article>
  );
}

interface LogRowProps {
  readonly trip: LogTrip;
  readonly day: string;
  readonly hasOdometers: boolean;
  readonly showsPayer: boolean;
}

function LogRow({ trip, day, hasOdometers, showsPayer }: LogRowProps) {
  const t = useTranslations('tripLog');
  const trips = useTranslations('trips');
  const format = useFormat();
  const isNoShow = trip.status === 'NO_SHOW';
  const wasCancelled = isCancelled(trip.status);
  const cell = 'py-2 pr-2.5';
  const has = (gap: LogGap) => trip.gaps.includes(gap);

  /** With the day only when it is another one, for example after midnight. */
  const time = (moment: string) =>
    format.dayTime(moment).startsWith(day)
      ? format.fullTime(moment)
      : `${format.fullTime(moment)} (${format.day(format.dayTime(moment).slice(0, 10))})`;
  const timeCell = (moment: string | null, gap?: LogGap) => (
    <td className={classes(cell, 'tabular-nums')}>
      {moment === null ? <Unknown isMissing={gap !== undefined && has(gap)} /> : time(moment)}
    </td>
  );
  const odometerCell = (value: number | null, gap: LogGap, isWrong = false) =>
    hasOdometers && (
      <td className={classes(cell, 'tabular-nums')}>
        {value === null ? <Unknown isMissing={has(gap)} /> : format.number(value)}
        {isWrong && (
          <span className="block print:hidden">
            <Badge tone="warning">{t('check')}</Badge>
          </span>
        )}
      </td>
    );
  const miles = odometerMiles(trip.pickupOdometer, trip.dropoffOdometer);
  const passenger = [
    trip.memberNumber && t('memberId', { number: trip.memberNumber }),
    trip.levelOfService,
    trip.escorts > 0 && t('escorts', { count: trip.escorts }),
    trip.careAttendants > 0 && t('careAttendants', { count: trip.careAttendants }),
    showsPayer && trip.payerName,
  ].filter((line) => typeof line === 'string' && line !== '');

  return (
    <tr className="border-line break-inside-avoid border-b align-top">
      <td className={cell}>
        <span className="block font-medium">
          {trip.payerTripNumber ?? t('number', { number: trip.number })}
        </span>
        {trip.payerTripNumber !== null && (
          <span className="text-muted block">{t('number', { number: trip.number })}</span>
        )}
        {trip.isOutside && <span className="text-muted block">{t('outside')}</span>}
        {trip.isCorrected && <span className="text-muted block">{t('corrected')}</span>}
      </td>
      <td className={cell}>
        <span className="block font-medium">{trip.memberName}</span>
        {passenger.map((line, index) => (
          <span key={index} className="text-muted block">
            {line}
          </span>
        ))}
      </td>
      <td className={cell}>
        {[trip.pickup, ...trip.stops, trip.dropoff].map(({ label, address }, index, all) => (
          <span key={index} className="block">
            <span className="text-muted">
              {index === 0 ? t('from') : index === all.length - 1 ? t('to') : t('stop')}
            </span>{' '}
            {placeOf(label, address)}
          </span>
        ))}
      </td>
      {/* A trip done outside was never planned here. */}
      <td className={classes(cell, 'tabular-nums')}>
        {!trip.isOutside &&
          (trip.plannedAt === null ? t('willCall') : format.fullTime(trip.plannedAt))}
      </td>
      {/* Nobody arrives for a cancelled trip any more, so there is no line to fill in. */}
      {wasCancelled && trip.arrivedAt === null ? <td /> : timeCell(trip.arrivedAt, 'arrival')}
      {wasCancelled ? (
        <td colSpan={hasOdometers ? 6 : 4} className="py-2">
          <span className="font-medium">
            {trip.cancelledAt === null
              ? trips(`status.${trip.status}`)
              : t('cancelledAt', {
                  status: trips(`status.${trip.status}`),
                  time: time(trip.cancelledAt),
                })}
          </span>
          {trip.cancelNote !== null && `: ${trip.cancelNote}`}
        </td>
      ) : isNoShow ? (
        <td colSpan={hasOdometers ? 6 : 4} className="py-2">
          <span className="font-medium">{trips('status.NO_SHOW')}</span>
          {trip.noShowReason !== null && `: ${trip.noShowReason}`}
        </td>
      ) : (
        <>
          {timeCell(trip.pickedUpAt, 'pickupTime')}
          {odometerCell(trip.pickupOdometer, 'pickupOdometer')}
          {timeCell(trip.droppedOffAt, 'dropoffTime')}
          {odometerCell(trip.dropoffOdometer, 'dropoffOdometer', has('odometerOrder'))}
          <td className={classes(cell, 'tabular-nums')}>
            {miles === null ? <Blank /> : format.number(miles)}
          </td>
          <td className="w-40 py-2">
            {trip.signature !== null && (
              <>
                <Drawing
                  drawing={trip.signature.drawing}
                  label={trips('signatureOf', { name: trip.signature.name })}
                  className="h-10 max-w-full"
                />
                <span className="text-muted block">
                  {`${trip.signature.name} (${trips(`signers.${trip.signature.signer}`)})`}
                </span>
              </>
            )}
            {trip.signature === null &&
              (trip.unsignedReason === null ? (
                <Unknown isMissing={has('signature')} isTall />
              ) : (
                t('unsigned', { reason: trip.unsignedReason })
              ))}
          </td>
        </>
      )}
    </tr>
  );
}

/** An empty line to write on. */
function Blank({ isTall = false }: { isTall?: boolean }) {
  return (
    <span aria-hidden className={classes('border-muted block border-b', isTall ? 'h-12' : 'h-6')} />
  );
}

/** On the screen it says that something is missing, and on paper there is room to write it. */
function Unknown({ isMissing, isTall = false }: { isMissing: boolean; isTall?: boolean }) {
  const t = useTranslations('tripLog');
  return isMissing ? (
    <>
      <span className="print:hidden">
        <Badge tone="warning">{t('missing')}</Badge>
      </span>
      <span className="hidden print:block">
        <Blank isTall={isTall} />
      </span>
    </>
  ) : (
    <Blank isTall={isTall} />
  );
}

function SignatureLine({ label, children }: { label: string; children?: ReactNode }) {
  return (
    <div>
      <div className="border-muted flex h-13 items-end border-b">{children}</div>
      <p className="text-muted mt-1 text-xs">{label}</p>
    </div>
  );
}
