import type { ClaimBatchState } from '@armoosa/domain';
import { useTranslations } from 'next-intl';
import { Badge, type Tone } from '@/components/feedback';

const TONES: Readonly<Record<ClaimBatchState, Tone>> = {
  TEST: 'neutral',
  READY: 'warning',
  SENT: 'good',
  CANCELLED: 'neutral',
};

export function ClaimStateBadge({ state }: { state: ClaimBatchState }) {
  const t = useTranslations('claims.states');
  return <Badge tone={TONES[state]}>{t(state)}</Badge>;
}
