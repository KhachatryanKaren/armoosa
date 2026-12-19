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

interface ClaimAnswerBadgeProps {
  readonly answer: ClaimAnswerKind | null;
  /** The claim asks the payer to cancel another one. */
  readonly isVoid?: boolean;
}

export function ClaimAnswerBadge({ answer, isVoid = false }: ClaimAnswerBadgeProps) {
  const t = useTranslations('claims.answer');
  if (isVoid && answer === 'ACCEPTED') {
    return <Badge tone="good">{t('voidKinds.ACCEPTED')}</Badge>;
  }
  return (
    <Badge tone={answer === null ? 'neutral' : ANSWER_TONES[answer]}>
      {answer === null
        ? t('none')
        : t(isVoid && answer === 'REFUSED' ? 'voidKinds.REFUSED' : `kinds.${answer}`)}
    </Badge>
  );
}

export function ClaimStateBadge({ state }: { state: ClaimBatchState }) {
  const t = useTranslations('claims.states');
  return <Badge tone={TONES[state]}>{t(state)}</Badge>;
}
