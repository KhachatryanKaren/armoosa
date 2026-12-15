import type { BoardRun } from '@armoosa/contracts';
import { POSITION_LOST_MINUTES } from '@armoosa/domain';
import { useTranslations } from 'next-intl';
import { Badge } from '@/components/feedback';

/** Where the driver is. As numbers, until a map provider is chosen. */
export function RunPosition({ shift }: { shift: NonNullable<BoardRun['shift']> }) {
  const t = useTranslations('dispatch.position');
  const { position, startedMinutesAgo } = shift;
  const silentFor = position?.minutesAgo ?? startedMinutesAgo;
  const isLost = silentFor > POSITION_LOST_MINUTES;

  if (position === null && !isLost) {
    return <p className="text-muted">{t('waiting')}</p>;
  }
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
      {isLost && (
        <Badge tone="warning">
          {silentFor < 60
            ? t('lost', { count: silentFor })
            : t('lostHours', { count: Math.floor(silentFor / 60) })}
        </Badge>
      )}
      {position !== null && (
        <p className="text-muted">
          {isLost ? t('last') : t('now', { count: position.minutesAgo })}{' '}
          {/* One click selects both numbers for a map. */}
          <span className="tabular-nums select-all">
            {position.latitude.toFixed(5)}, {position.longitude.toFixed(5)}
          </span>{' '}
          {t('accuracy', { meters: Math.ceil(position.accuracy) })}
        </p>
      )}
    </div>
  );
}
