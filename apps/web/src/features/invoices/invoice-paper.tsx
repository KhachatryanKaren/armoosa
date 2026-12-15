import type { OpenedInvoice } from '@armoosa/contracts';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { classes } from '@/components/classes';
import { Badge } from '@/components/feedback';
import { useCompany } from '@/features/auth/session';
import { useFormat } from '@/lib/format';
import { InvoiceStateBadge } from './invoice-state';

interface InvoicePaperProps {
  readonly opened: OpenedInvoice;
  readonly busy: boolean;
  /** Only for a draft that this person may change. */
  readonly onRemove?: (tripId: string) => void;
}

/** `8185550101` as `(818) 555-0101`. Other numbers stay as they are. */
const phoneText = (phone: string) =>
  phone.replace(/^(?:\+?1)?(\d{3})(\d{3})(\d{4})$/, '($1) $2-$3');

/** The invoice as it is printed. The browser also saves it as a PDF. */
export function InvoicePaper({ opened, busy, onRemove }: InvoicePaperProps) {
  const t = useTranslations('invoices');
  const charges = useTranslations('charges');
  const trips = useTranslations('trips');
  const format = useFormat();
  const { company } = useCompany();
  const { invoice, document, currency } = opened;
  const money = (value: string) => format.money(value, currency);

  const facts: [string, string | null][] = [
    [t('issuedOn'), invoice.issuedOn && format.day(invoice.issuedOn)],
    [t('dueOn'), invoice.dueOn && format.day(invoice.dueOn)],
    [t('period'), t('fromTo', { from: format.day(invoice.from), to: format.day(invoice.to) })],
    [t('trips'), format.number(invoice.trips)],
  ];
  const contact = [
    document.company.phone && phoneText(document.company.phone),
    document.company.email,
    document.company.taxId && t('taxId', { id: document.company.taxId }),
  ];
  const sums: [string, string][] = [
    [t('total'), invoice.total],
    ...(Number(invoice.paid) === 0 ? [] : [[t('paid'), invoice.paid] as [string, string]]),
  ];

  return (
    <article className="border-line bg-surface rounded-lg border p-5 md:p-10 print:rounded-none print:border-0 print:p-0">
      <header className="flex flex-wrap justify-between gap-6">
        <div>
          <p className="text-lg font-semibold">{document.company.name}</p>
          <p className="whitespace-pre-line">{document.company.address}</p>
          {contact.map((line) => line && <p key={line}>{line}</p>)}
        </div>
        <div className="sm:text-right">
          {invoice.number !== null && <p className="text-muted">{t('one')}</p>}
          <p className="text-2xl font-semibold tracking-tight tabular-nums">
            {invoice.number ?? t('draftTitle')}
          </p>
          {invoice.state !== 'DRAFT' && (
            // A payer knows that a new invoice is not paid yet.
            <p className={classes('mt-1', invoice.state === 'OPEN' && 'print:hidden')}>
              <InvoiceStateBadge state={invoice.state} />
            </p>
          )}
        </div>
      </header>
      <div className="border-line mt-6 flex flex-wrap justify-between gap-6 border-t pt-6">
        <div>
          <p className="text-muted">{t('billTo')}</p>
          <p className="font-semibold">{document.payer.name}</p>
          <p className="whitespace-pre-line">{document.payer.address}</p>
          {document.payer.contact !== null && (
            <p>{t('attention', { name: document.payer.contact })}</p>
          )}
        </div>
        <dl className="grid grid-cols-[auto_auto] content-start gap-x-6 gap-y-1">
          {facts.map(
            ([label, value]) =>
              value !== null && (
                <div key={label} className="contents">
                  <dt className="text-muted">{label}</dt>
                  <dd className="text-right tabular-nums">{value}</dd>
                </div>
              ),
          )}
        </dl>
      </div>
      {document.items.length === 0 ? (
        <p className="text-muted py-10 text-center">{t('noTrips')}</p>
      ) : (
        <table className="mt-8 w-full text-left">
          <thead>
            <tr className="border-ink border-b text-xs">
              <th scope="col" className="py-2 pr-4 font-medium">
                {t('date')}
              </th>
              <th scope="col" className="py-2 pr-4 font-medium">
                {t('trip')}
              </th>
              <th scope="col" className="py-2 text-right font-medium">
                {t('amount')}
              </th>
            </tr>
          </thead>
          <tbody>
            {document.items.map((item) => (
              <tr
                key={item.tripId}
                className="border-line break-inside-avoid border-b align-top print:text-xs"
              >
                <td className="py-3 pr-4 whitespace-nowrap">{format.day(item.serviceDate)}</td>
                <td className="py-3 pr-4">
                  <p>
                    <span className="font-medium">{item.memberName}</span>
                    {item.memberNumber !== null && (
                      <span className="text-muted">{` · ${item.memberNumber}`}</span>
                    )}
                  </p>
                  <p>{t('route', { from: item.from, to: item.to })}</p>
                  <p className="text-muted text-xs">
                    {[
                      t('tripNumber', { number: String(item.tripNumber) }),
                      item.levelOfService,
                      item.status !== 'COMPLETED' && trips(`status.${item.status}`),
                      item.authorizationNumber !== null &&
                        t('authorization', { number: item.authorizationNumber }),
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                  <ul className="text-muted flex flex-wrap gap-x-4 text-xs tabular-nums">
                    {item.lines.map(({ type, code, units, rate, amount }) => (
                      <li key={type}>
                        {[charges(`lines.${type}`), code].filter(Boolean).join(' ')}
                        {Number(units) === 1
                          ? `: ${money(amount)}`
                          : `: ${format.number(Number(units))} × ${money(rate)} = ${money(amount)}`}
                      </li>
                    ))}
                  </ul>
                  {item.isOutdated && (
                    <p className="mt-1.5 print:hidden">
                      <Link href={`/${company.slug}/charges?open=${item.tripId}`}>
                        <Badge tone="warning">{charges('check')}</Badge>
                      </Link>
                    </p>
                  )}
                </td>
                <td className="py-3 text-right whitespace-nowrap tabular-nums">
                  {money(item.amount)}
                  {onRemove !== undefined && (
                    <button
                      type="button"
                      disabled={busy}
                      aria-label={t('removeTrip', { number: String(item.tripNumber) })}
                      className="text-muted hover:text-danger mt-1 ml-auto block text-xs underline disabled:opacity-55 print:hidden"
                      onClick={() => onRemove(item.tripId)}
                    >
                      {t('remove')}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <dl className="mt-6 ml-auto grid max-w-xs break-inside-avoid grid-cols-[1fr_auto] gap-y-1.5 tabular-nums">
        {sums.map(([label, value]) => (
          <div key={label} className="contents">
            <dt>{label}</dt>
            <dd className="pl-8 text-right">{money(value)}</dd>
          </div>
        ))}
        {invoice.state !== 'VOID' && (
          <div className="contents text-base font-semibold">
            <dt className="border-ink border-t pt-1.5">{t('balance')}</dt>
            <dd className="border-ink border-t pt-1.5 pl-8 text-right">{money(invoice.balance)}</dd>
          </div>
        )}
      </dl>
      {[
        [t('payTo'), document.company.paymentInstructions],
        [t('note'), opened.note],
      ].map(
        ([label, value]) =>
          value != null && (
            <div key={label} className="mt-6 break-inside-avoid">
              <p className="text-muted">{label}</p>
              <p className="whitespace-pre-line">{value}</p>
            </div>
          ),
      )}
    </article>
  );
}
