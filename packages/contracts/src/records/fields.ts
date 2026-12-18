import { MAX_BREAKS, MOST_ODOMETER, WEEKDAYS } from '@armoosa/domain';
import { z } from 'zod';

const nothingToNull = <T>(value: T | null | undefined): T | null => value ?? null;

export const wholeNumber = (min: number, max: number) => z.int().min(min).max(max);
export const optionalWholeNumber = (min: number, max: number) =>
  wholeNumber(min, max).nullish().transform(nothingToNull);

export const optionalOdometer = optionalWholeNumber(0, MOST_ODOMETER);

/** Exact amounts travel as text, because JavaScript numbers round them. */
const decimalText = (digits: number, decimals: number) =>
  z.string().regex(new RegExp(`^\\d{1,${digits}}(\\.\\d{1,${decimals}})?$`));
export const money = decimalText(8, 2);
export const optionalMoney = money.nullish().transform(nothingToNull);
export const quantity = decimalText(6, 3);
/** Longer rides are almost always typing mistakes. */
export const miles = decimalText(4, 2).refine((value) => Number(value) <= 2000, {
  message: 'unlikely_miles',
});

export const optionalMiles = z
  .union([z.literal(''), miles])
  .nullish()
  .transform((value) => value || null);

export const optionalEmail = z
  .union([z.literal(''), z.string().trim().toLowerCase().pipe(z.email())])
  .nullish()
  .transform((value) => (value === '' ? null : nothingToNull(value)));

/** Accepts usual ways of writing a number and keeps only the digits and a leading plus. */
export const optionalPhone = z
  .string()
  .trim()
  .nullish()
  .transform((value) => value?.replace(/[\s().-]/g, '') || null)
  .refine((value) => value === null || /^\+?\d{7,15}$/.test(value), { message: 'invalid_phone' });

const DAY_MS = 24 * 60 * 60 * 1000;
const daysFromToday = (days: number) =>
  new Date(Date.now() + days * DAY_MS).toISOString().slice(0, 10);

const EARLIEST_DATE = '1990-01-01';

/** A calendar day, `YYYY-MM-DD`. Far dates are almost always typing mistakes. */
export const date = z.iso
  .date()
  .refine((value) => value >= EARLIEST_DATE && value <= daysFromToday(20 * 365), {
    message: 'unlikely_date',
  });
export const optionalDate = date.nullish().transform(nothingToNull);

/** Something that already happened. One day is allowed for people in an earlier timezone. */
export const pastDate = date.refine((value) => value <= daysFromToday(1), {
  message: 'future_date',
});

export const birthDate = z.iso
  .date()
  .refine((value) => value >= '1900-01-01' && value <= daysFromToday(1), {
    message: 'unlikely_date',
  })
  .nullish()
  .transform(nothingToNull);

/** Clock time in the company's timezone. */
export const clockTime = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
export const optionalTime = z
  .union([z.literal(''), clockTime])
  .nullish()
  .transform((value) => value || null);

/** A day and a time on the clock of the company, `YYYY-MM-DDTHH:mm`. */
export const optionalDayTime = z
  .union([z.literal(''), z.iso.datetime({ local: true, precision: -1 })])
  .nullish()
  .transform((value) => value || null);

/** Always saved from Monday to Sunday, each day once. */
export const weekdays = z
  .array(z.enum(WEEKDAYS))
  .refine((days) => days.length > 0, { message: 'no_weekday' })
  .transform((days) => WEEKDAYS.filter((day) => days.includes(day)));

/** Like `12:00-12:30`. Their times are checked together with the hours of the run. */
export const breaks = z
  .array(z.string().max(11))
  .max(MAX_BREAKS)
  .transform((list) => list.toSorted())
  .default([]);

export const reference = z.uuid();
export const optionalReference = z
  .union([z.literal(''), z.uuid()])
  .nullish()
  .transform((value) => value || null);

export const choice = <const T extends readonly [string, ...string[]]>(values: T) => z.enum(values);

/** Wrong order is reported on the second date. Empty dates are fine. */
export function inOrder(
  first: string | null | undefined,
  second: string | null | undefined,
): boolean {
  return !first || !second || first <= second;
}
