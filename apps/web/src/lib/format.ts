import { breaksInOrder, toLocal, toLocalText, WEEKDAYS, type Weekday } from '@armoosa/domain';
import { useLocale } from 'next-intl';
import { useMemo } from 'react';
import { useCompany } from '@/features/auth/session';

/** Today as `YYYY-MM-DD` in the company's timezone, not the browser's. */
export function todayIn(timezone: string, now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: timezone }).format(now);
}

/** Days from one calendar day to another. Negative when the second is earlier. */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
}

export function addDays(day: string, days: number): string {
  return new Date(Date.parse(day) + days * 86_400_000).toISOString().slice(0, 10);
}

/** The whole month before this one. */
export function lastMonth(today: string): { from: string; to: string } {
  const to = addDays(`${today.slice(0, 7)}-01`, -1);
  return { from: `${to.slice(0, 7)}-01`, to };
}

/** `06,20` and `6.20` mean the same. An empty field is zero. */
export const toDecimal = (value: string): string => value.trim().replace(',', '.') || '0';

/** `8185550101` as `(818) 555-0101`. Other numbers stay as they are. */
export const phoneText = (phone: string): string =>
  phone.replace(/^(?:\+?1)?(\d{3})(\d{3})(\d{4})$/, '($1) $2-$3');

/** For example `5 minutes ago`, or `in 20 minutes` for a planned time. */
export function agoText(locale: string, moment: string, now = Date.now()): string {
  const minutes = Math.round((Date.parse(moment) - now) / 60_000);
  const text = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
  if (Math.abs(minutes) < 60) return text.format(minutes, 'minute');
  const hours = Math.round(minutes / 60);
  return Math.abs(hours) < 24
    ? text.format(hours, 'hour')
    : text.format(Math.round(hours / 24), 'day');
}

/** Dates, times and money in the way of the open company. */
export function useFormat() {
  const locale = useLocale();
  const { timezone, currency } = useCompany().company;
  return useMemo(() => {
    // A calendar day has no timezone, so it is always read and shown as UTC.
    const day = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' });
    const moment = new Intl.DateTimeFormat(locale, {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: timezone,
    });
    const time = new Intl.DateTimeFormat(locale, { timeStyle: 'short', timeZone: timezone });
    const plainTime = new Intl.DateTimeFormat(locale, { timeStyle: 'short', timeZone: 'UTC' });
    const fullTime = new Intl.DateTimeFormat(locale, {
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
      timeZone: timezone,
    });
    const monthDay = new Intl.DateTimeFormat(locale, {
      month: 'short',
      day: 'numeric',
      timeZone: timezone,
    });
    const weekday = new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' });
    const amount = new Intl.NumberFormat(locale, { style: 'currency', currency });
    const number = new Intl.NumberFormat(locale);
    const decimal = new Intl.NumberFormat(locale, { minimumFractionDigits: 2 });
    const clockTime = (value: string) => plainTime.format(new Date(`1970-01-01T${value}Z`));
    return {
      today: todayIn(timezone),
      day: (value: string) => day.format(new Date(value)),
      moment: (value: string) => moment.format(new Date(value)),
      time: (value: string) => time.format(new Date(value)),
      /** A saved moment without its year and time, for example `Nov 17`. */
      monthDay: (value: string) => monthDay.format(new Date(value)),
      /** From 00:00 to 23:59, as payers want it in a trip log. */
      fullTime: (value: string) => fullTime.format(new Date(value)),
      /** A saved clock time, for example `14:00`. */
      clockTime,
      /** The breaks of a run, for example `12:00 PM – 12:30 PM`. */
      breaks: (startTime: string, breaks: readonly string[]) =>
        breaksInOrder(startTime, breaks)
          .map(({ from, to }) => `${clockTime(from)} – ${clockTime(to)}`)
          .join(', '),
      /** Short name of a weekday. The first day of 2024 was a Monday. */
      weekday: (value: Weekday) =>
        weekday.format(new Date(Date.UTC(2024, 0, 1 + WEEKDAYS.indexOf(value)))),
      /** The time now, as a time field needs it. */
      clock: () => toLocal(new Date(), timezone).time,
      /** A saved moment, as a date and time field needs it. */
      dayTime: (value: string) => toLocalText(new Date(value), timezone),
      /** A saved document keeps its currency, also when the company has another one now. */
      money: (value: string, code = currency) =>
        (code === currency
          ? amount
          : new Intl.NumberFormat(locale, { style: 'currency', currency: code })
        ).format(Number(value)),
      number: (value: number) => number.format(value),
      decimal: (value: string) => decimal.format(Number(value)),
      /** For example `$`. */
      currencySign: (code = currency) =>
        new Intl.NumberFormat(locale, { style: 'currency', currency: code })
          .formatToParts(0)
          .find(({ type }) => type === 'currency')?.value ?? code,
    };
  }, [locale, timezone, currency]);
}
