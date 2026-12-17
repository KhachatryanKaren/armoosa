import type { ClaimAnswerKind, ClaimBatchState } from '@armoosa/domain';
import { useTranslations } from 'next-intl';
import { Badge, type Tone } from '@/components/feedback';

const TONES: Readonly<Record<ClaimBatchState, Tone>> = {
  TEST: 'neutral',
  READY: 'warning',
  SENT: 'good',
  CANCELLED: 'neutral',
};

const ANSWER_TONES: Readonly<Record<ClaimAnswerKind, Tone>> = {
  ACCEPTED: 'neutral',
  REFUSED: 'danger',
  PAID: 'good',
};

export function ClaimAnswerBadge({ answer }: { answer: ClaimAnswerKind | null }) {
  const t = useTranslations('claims.answer');
  return (
    <Badge tone={answer === null ? 'neutral' : ANSWER_TONES[answer]}>
      {answer === null ? t('none') : t(`kinds.${answer}`)}
    </Badge>
  );
}

export function ClaimStateBadge({ state }: { state: ClaimBatchState }) {
  const t = useTranslations('claims.states');
  return <Badge tone={TONES[state]}>{t(state)}</Badge>;
}
