'use client';

import type { RecordItem } from '@armoosa/contracts';
import { useTranslations } from 'next-intl';
import { classes } from '@/components/classes';
import { Badge, type Tone } from '@/components/feedback';
import { WEEK } from '@/components/weekdays';
import { daysBetween, phoneText, useFormat } from '@/lib/format';
import type { FieldSpec } from './forms';
import { useRecordText } from './use-record-text';

const WARNING_DAYS = 30;
const WARNING_LEFT = 5;

export const STATUS_TONES: Partial<Record<string, Tone>> = {
  ACTIVE: 'good',
  AUTOMATIC: 'good',
  RESOLVED: 'good',
  OPEN: 'warning',
  ON_LEAVE: 'warning',
  OUT_OF_SERVICE: 'danger',
  MEDIUM: 'warning',
  HIGH: 'danger',
  CRITICAL: 'danger',
};
const BADGE_FIELDS = new Set(['status', 'severity', 'creation']);

interface RecordValueProps {
  readonly spec: FieldSpec;
  readonly item: RecordItem;
  readonly names: Readonly<Record<string, string>>;
}

/** One value of a record as people read it. */
export function RecordValue({ spec: { name, type, deadline }, item, names }: RecordValueProps) {
  const t = useTranslations('records');
  const text = useRecordText();
  const format = useFormat();
  const value = item[name];

  if (type === 'check') {
    return value === true ? t('yes') : t('no');
  }
  if (value === null || value === undefined || value === '') {
    return <span className="text-muted">–</span>;
  }
  if (type === 'left' && typeof value === 'number' && value <= WARNING_LEFT) {
    return <Badge tone={value > 0 ? 'warning' : 'danger'}>{format.number(value)}</Badge>;
  }
  if (typeof value === 'number') {
    return <span className="tabular-nums">{format.number(value)}</span>;
  }
  if (type === 'weekdays' && Array.isArray(value)) {
    const days = WEEK.filter((day) => value.includes(day)).map(format.weekday);
    return <span className="md:whitespace-nowrap">{days.join(' · ')}</span>;
  }
  if (typeof value !== 'string') {
    return null;
  }

  switch (type) {
    case 'reference':
      return <span className="md:whitespace-nowrap">{names[value] ?? t('unknownRecord')}</span>;
    case 'money':
      return <span className="tabular-nums">{format.money(value)}</span>;
    case 'time':
      return <span className="tabular-nums">{format.clockTime(value)}</span>;
    case 'color':
      return (
        <span
          role="img"
          aria-label={value}
          className="border-line inline-block size-4 rounded-full border align-middle"
          style={{ backgroundColor: value }}
        />
      );
    case 'choice':
      return BADGE_FIELDS.has(name) ? (
        <Badge tone={STATUS_TONES[value] ?? 'neutral'}>{text.choice(value)}</Badge>
      ) : (
        text.choice(value)
      );
    case 'date': {
      const day = <span className="whitespace-nowrap tabular-nums">{format.day(value)}</span>;
      const daysLeft = daysBetween(format.today, value);
      if (deadline !== true || daysLeft > WARNING_DAYS) {
        return day;
      }
      return (
        <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
          {day}
          {daysLeft < 0 ? (
            <Badge tone="danger">{t('expired')}</Badge>
          ) : (
            <Badge tone="warning">{t('daysLeft', { days: daysLeft })}</Badge>
          )}
        </span>
      );
    }
    default:
      return name === 'phone' ? (
        <span className="whitespace-nowrap tabular-nums">{phoneText(value)}</span>
      ) : (
        // A name gets its whole width before the other columns, so it is rarely cut.
        <span
          className={classes('line-clamp-2 break-words', name === 'name' && 'md:w-max md:max-w-64')}
        >
          {value}
        </span>
      );
  }
}
