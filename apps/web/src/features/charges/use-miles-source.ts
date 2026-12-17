import type { OpenedCharge } from '@armoosa/contracts';
import { useTranslations } from 'next-intl';
import { useFormat } from '@/lib/format';

/** Says where the suggested miles come from. */
export function useMilesSource() {
  const t = useTranslations('charges');
  const format = useFormat();
  return ({ milesBy, milesFrom }: OpenedCharge['suggestion']): string | undefined => {
    switch (milesBy) {
      case 'payer':
        return t('milesOfPayer');
      case 'odometer':
        return t('milesOfOdometer');
      case 'route':
        return milesFrom === null ? undefined : t('milesFrom', { day: format.day(milesFrom) });
      case null:
        return undefined;
    }
  };
}
