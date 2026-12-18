'use client';

import { WEEKDAYS, type Weekday } from '@armoosa/domain';
import { useTranslations } from 'next-intl';
import { useFormat } from '@/lib/format';
import { classes } from './classes';

const GROUPS = {
  work: ['MON', 'TUE', 'WED', 'THU', 'FRI'],
  odd: ['MON', 'WED', 'FRI'],
  even: ['TUE', 'THU', 'SAT'],
} as const satisfies Record<string, readonly Weekday[]>;

/** A week in a calendar of the United States begins on Sunday. */
export const WEEK = ['SUN', ...WEEKDAYS.filter((day) => day !== 'SUN')] as const;

interface WeekdaysProps {
  readonly id: string;
  readonly label: string;
  readonly value: readonly string[];
  readonly error: string | undefined;
  readonly onChange: (days: Weekday[]) => void;
}

/** Seven switches, with shortcuts for the usual groups of days. */
export function Weekdays({ id, label, value, error, onChange }: WeekdaysProps) {
  const t = useTranslations('schedules.weekdayGroups');
  const choices = useTranslations('choices');
  const format = useFormat();
  const toggle = (day: Weekday) =>
    onChange(WEEKDAYS.filter((name) => value.includes(name) !== (name === day)));

  return (
    <fieldset
      className="flex flex-col gap-2 col-span-full"
      aria-describedby={error === undefined ? undefined : `${id}-note`}
    >
      <legend className="mb-1.5 font-semibold">
        {label}
        <span aria-hidden className="text-danger">
          {' *'}
        </span>
      </legend>
      <div className="flex flex-wrap gap-1.5">
        {WEEK.map((day) => {
          const chosen = value.includes(day);
          return (
            <label
              key={day}
              className={classes(
                'has-focus-visible:outline-accent cursor-pointer rounded-full border px-3.5 py-1 font-semibold transition-colors has-focus-visible:outline-2 has-focus-visible:outline-offset-2',
                chosen
                  ? 'border-accent bg-accent text-accent-ink'
                  : 'border-line bg-surface hover:bg-hover',
              )}
            >
              <input
                type="checkbox"
                className="sr-only"
                aria-label={choices(day)}
                checked={chosen}
                onChange={() => toggle(day)}
              />
              {format.weekday(day)}
            </label>
          );
        })}
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-muted mr-1">{t('quick')}</span>
        {Object.entries(GROUPS).map(([name, days]) => (
          <button
            key={name}
            type="button"
            className="chip px-3.5 py-1"
            onClick={() => onChange([...days])}
          >
            {t(name as keyof typeof GROUPS)}
          </button>
        ))}
      </div>
      {error !== undefined && (
        <p id={`${id}-note`} className="text-danger text-xs">
          {error}
        </p>
      )}
    </fieldset>
  );
}
