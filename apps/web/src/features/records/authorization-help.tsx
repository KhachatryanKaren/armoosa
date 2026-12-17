'use client';

import { coverageSchema } from '@armoosa/contracts';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { useCompany } from '@/features/auth/session';
import { api } from '@/lib/api-client';

interface AuthorizationHelpProps {
  readonly memberId: string;
  readonly payerId: string;
  /** The day of the trip, or the first day of a standing order. Empty while it is not known. */
  readonly day: string;
  /** The authorization that is chosen now. */
  readonly value: string;
  /** A saved record is never changed only by opening it. */
  readonly isSaved: boolean;
  readonly onUse: (id: string, number: string) => void;
}

const isDay = (text: string) => /^\d{4}-\d{2}-\d{2}$/.test(text);

/**
 * Chooses the authorization when there is exactly one, and says when the payer needs one that is
 * missing. Otherwise the problem is found only when the trip is given to a driver.
 */
export function AuthorizationHelp({
  memberId,
  payerId,
  day,
  value,
  isSaved,
  onUse,
}: AuthorizationHelpProps) {
  const t = useTranslations('records.authorization');
  const { path } = useCompany();
  const key = `${memberId} ${payerId} ${day}`;
  const [savedKey] = useState(isSaved ? key : null);
  /** What was chosen here and not by the person. */
  const filled = useRef('');
  const url = path(`passengers/${memberId}/coverage`);
  const { data: coverage } = useQuery({
    queryKey: [url, payerId, day],
    enabled: memberId !== '' && payerId !== '' && isDay(day),
    queryFn: () =>
      api.get(`${url}?${new URLSearchParams({ payerId, day }).toString()}`, coverageSchema),
    // Trips use up authorizations.
    staleTime: 0,
  });

  const fill = useEffectEvent(() => {
    const isOurs = value === '' || value === filled.current;
    if (coverage === undefined || key === savedKey || !isOurs) {
      return;
    }
    const [only, ...others] = coverage.authorizations;
    const next = only !== undefined && others.length === 0 ? only : { id: '', number: '' };
    if (next.id !== value) {
      filled.current = next.id;
      onUse(next.id, next.number);
    }
  });
  useEffect(() => fill(), [coverage, key]);

  if (coverage?.needsAuthorization !== true || value !== '') {
    return null;
  }
  const [first] = coverage.authorizations;
  return (
    <p role="status" className="text-warning mt-1 text-xs">
      {t(first === undefined ? 'noneForDay' : 'missing')}{' '}
      {first !== undefined && coverage.authorizations.length === 1 && (
        <button
          type="button"
          className="font-medium underline"
          onClick={() => onUse(first.id, first.number)}
        >
          {t('use', { number: first.number })}
        </button>
      )}
    </p>
  );
}
