'use client';

import { MAX_BREAKS } from '@armoosa/domain';
import { Plus, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/button';
import { FieldNote, Input } from '@/components/field';

interface BreaksFieldProps {
  readonly id: string;
  readonly label: string;
  /** Like `12:00-12:30`. A part that is not typed yet is missing. */
  readonly value: readonly string[];
  readonly error: string | undefined;
  readonly onChange: (breaks: string[]) => void;
}

const NEW_BREAK = '-';

/** The breaks of a working day. Most runs have none, so it starts as one small button. */
export function BreaksField({ id, label, value, error, onChange }: BreaksFieldProps) {
  const t = useTranslations('records.breaks');
  const replace = (index: number, next: string) =>
    onChange(value.map((one, place) => (place === index ? next : one)));

  return (
    <fieldset
      // The hidden name is placed inside of it, or else the whole window scrolls.
      className="relative col-span-full flex flex-col items-start gap-3"
      aria-describedby={error === undefined ? undefined : `${id}-note`}
    >
      <legend className="sr-only">{label}</legend>
      {value.map((one, index) => {
        const [from = '', to = ''] = one.split('-');
        const number = index + 1;
        return (
          <div key={index} className="flex w-full flex-wrap items-center gap-2">
            <span className="w-full font-semibold sm:w-20">{t('one', { number })}</span>
            <span className="min-w-0 flex-1 sm:w-36 sm:flex-none">
              <Input
                type="time"
                aria-label={t('from', { number })}
                aria-invalid={error !== undefined || undefined}
                value={from}
                onChange={({ target }) => replace(index, `${target.value}-${to}`)}
              />
            </span>
            <span aria-hidden>–</span>
            <span className="min-w-0 flex-1 sm:w-36 sm:flex-none">
              <Input
                type="time"
                aria-label={t('to', { number })}
                aria-invalid={error !== undefined || undefined}
                value={to}
                onChange={({ target }) => replace(index, `${from}-${target.value}`)}
              />
            </span>
            <Button
              variant="quiet"
              iconOnly
              title={t('remove', { number })}
              aria-label={t('remove', { number })}
              onClick={() => onChange(value.filter((_, place) => place !== index))}
            >
              <X aria-hidden className="size-4" />
            </Button>
          </div>
        );
      })}
      <FieldNote id={id} hint={undefined} error={error} />
      {value.length < MAX_BREAKS && (
        <button
          type="button"
          className="text-accent inline-flex items-center gap-1.5 disabled:opacity-60"
          onClick={() => onChange([...value, NEW_BREAK])}
        >
          <Plus aria-hidden className="size-3.5" />
          <span className="underline underline-offset-2">{t('add')}</span>
        </button>
      )}
    </fieldset>
  );
}
