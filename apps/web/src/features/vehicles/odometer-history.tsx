import { odometerHistorySchema } from '@armoosa/contracts';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/button';
import { EmptyState, Notice, Skeleton } from '@/components/feedback';
import { useCompany } from '@/features/auth/session';
import { api } from '@/lib/api-client';
import { useFormat } from '@/lib/format';
import { useErrorText } from '@/lib/use-error-text';

interface OdometerHistoryProps {
  readonly vehicleId: string;
  readonly onBack: () => void;
}

export function OdometerHistory({ vehicleId, onBack }: OdometerHistoryProps) {
  const t = useTranslations('odometer');
  const errorText = useErrorText();
  const format = useFormat();
  const { path } = useCompany();
  const url = path(`vehicles/${vehicleId}/odometer`);
  const history = useQuery({
    queryKey: [url],
    queryFn: () => api.get(url, odometerHistorySchema),
    staleTime: 0,
  });
  const { readings = [], hasMore = false } = history.data ?? {};
  const [newest] = readings;

  return (
    <>
      <div className="flex flex-1 flex-col gap-4 overflow-y-auto p-5">
        <h3 className="font-semibold">{t('title')}</h3>
        <p className="text-muted">{t('text')}</p>
        {history.isError && <Notice tone="danger">{errorText(history.error)}</Notice>}
        {history.isPending && <Skeleton />}
        {history.data !== undefined && newest === undefined && (
          <EmptyState title={t('none')} text={t('noneText')} />
        )}
        {newest !== undefined && (
          <>
            <p className="text-lg font-semibold tabular-nums">
              {t('newest', { value: newest.value })}
            </p>
            <ul className="border-line divide-line divide-y rounded-lg border">
              {readings.map(({ value, day, source, by, distance }, index) => (
                <li key={index} className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-0.5 p-3">
                  <span className="font-medium">{format.day(day)}</span>
                  <span className="text-right font-medium tabular-nums">
                    {format.number(value)}
                  </span>
                  <span className="text-muted">
                    {[t(`source.${source}`), by].filter(Boolean).join(', ')}
                  </span>
                  {distance !== null && distance >= 0 && (
                    <span className="text-muted text-right tabular-nums">
                      {t('since', { distance })}
                    </span>
                  )}
                  {distance !== null && distance < 0 && (
                    <span className="text-danger col-span-2">
                      {t('tooLow', { distance: -distance })}
                    </span>
                  )}
                </li>
              ))}
            </ul>
            {hasMore && <p className="text-muted">{t('more', { count: readings.length })}</p>}
          </>
        )}
      </div>
      <footer className="border-line flex justify-end border-t px-5 py-3.5">
        <Button onClick={onBack}>{t('back')}</Button>
      </footer>
    </>
  );
}
