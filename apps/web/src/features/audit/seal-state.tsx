'use client';

import { historyCheckSchema, type HistoryProblem } from '@armoosa/contracts';
import { useQuery } from '@tanstack/react-query';
import { ShieldCheck } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Notice } from '@/components/feedback';
import { api } from '@/lib/api-client';
import { useFormat } from '@/lib/format';
import { useErrorText } from '@/lib/use-error-text';

const MOST_SHOWN = 10;

/** Compares the saved events with their daily seals each time the history is opened. */
export function SealState({ url }: { url: string }) {
  const t = useTranslations('audit.seal');
  const errorText = useErrorText();
  const format = useFormat();
  const check = useQuery({
    queryKey: [url, 'check'],
    queryFn: () => api.get(`${url}/check`, historyCheckSchema),
  });

  if (check.isError) {
    return <Notice tone="danger">{errorText(check.error)}</Notice>;
  }
  if (check.data === undefined) {
    return <p className="text-muted">{t('checking')}</p>;
  }
  const { sealedUntil, events, problems } = check.data;
  if (problems.length === 0) {
    return (
      <p className="text-muted flex items-center gap-2">
        <ShieldCheck aria-hidden className="text-accent size-5 shrink-0" />
        {sealedUntil === null
          ? t('none')
          : t('good', { count: events, day: format.day(sealedUntil) })}
      </p>
    );
  }
  const describe = ({ day, sealedEvents, foundEvents }: HistoryProblem) => {
    const values = { day: format.day(day), sealed: sealedEvents ?? 0, found: foundEvents };
    if (sealedEvents === null) {
      return t('noSeal', values);
    }
    return sealedEvents === foundEvents ? t('changed', values) : t('otherNumber', values);
  };
  return (
    <Notice tone="danger">
      <p className="font-medium">{t('bad')}</p>
      <p>{t('badText')}</p>
      <ul className="mt-2 list-disc pl-5">
        {problems.slice(0, MOST_SHOWN).map((problem) => (
          <li key={problem.day}>{describe(problem)}</li>
        ))}
      </ul>
      {problems.length > MOST_SHOWN && (
        <p className="mt-1">{t('more', { count: problems.length - MOST_SHOWN })}</p>
      )}
    </Notice>
  );
}
