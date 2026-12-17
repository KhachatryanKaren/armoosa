import type { Alert } from '@armoosa/contracts';
import { useTranslations } from 'next-intl';
import { useCompany } from '@/features/auth/session';
import { useRecordText } from '@/features/records/use-record-text';
import { todayIn, useFormat } from '@/lib/format';

/** What an alert says, and where a person can do something about it. */
export function useAlertText() {
  const t = useTranslations('alerts');
  const record = useRecordText();
  const format = useFormat();
  const { company } = useCompany();

  /** Why nobody is there yet. */
  const reasonOf = ({ kind, trip, run }: Alert) => {
    if (trip === null || trip.status === 'WILL_CALL' || kind === 'WAY_BACK') return null;
    if (trip.status === 'EN_ROUTE') return t('reason.onTheWay');
    if (trip.status === 'ARRIVED') return t('reason.atPickup');
    if (run === null) return t('reason.noRun');
    return run.driverName === null ? t('reason.noDriver') : t('reason.notLeft');
  };

  return (alert: Alert) => {
    const { kind, trip, run, problem, speed, day, moment } = alert;
    const board = `/${company.slug}/dispatch?date=${day}`;
    // An old problem needs its day too.
    const isToday = todayIn(company.timezone, new Date(moment)) === format.today;
    const time = isToday ? format.time(moment) : format.moment(moment);
    const name = trip?.memberName ?? run?.driverName ?? run?.name ?? '';
    return {
      title: problem === null ? t(`kind.${kind}`) : record.choice(problem.type),
      name,
      text:
        problem === null
          ? [
              t(`text.${kind}`, {
                time,
                top: speed === null ? '' : t(`speed.${speed.unit}`, { speed: speed.top }),
                limit: speed === null ? '' : t(`speed.${speed.unit}`, { speed: speed.limit }),
              }),
              reasonOf(alert),
            ]
              .filter((part) => part !== null)
              .join(' ')
          : problem.description,
      details: [
        ...(trip === null ? [] : [t('trip', { number: trip.number })]),
        ...(run === null || run.name === name ? [] : [run.name]),
        ...(run?.driverName == null || run.driverName === name ? [] : [run.driverName]),
      ].join(', '),
      href: trip === null ? `${board}#run-${run?.id}` : `${board}&open=${trip.id}`,
    };
  };
}
