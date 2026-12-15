import type { InvoiceState } from '@armoosa/domain';
import { useTranslations } from 'next-intl';
import { Badge, type Tone } from '@/components/feedback';

const TONES: Readonly<Record<InvoiceState, Tone>> = {
  DRAFT: 'neutral',
  OPEN: 'warning',
  OVERDUE: 'danger',
  PAID: 'good',
  VOID: 'neutral',
};

export function InvoiceStateBadge({ state }: { state: InvoiceState }) {
  const t = useTranslations('invoices.states');
  return <Badge tone={TONES[state]}>{t(state)}</Badge>;
}
