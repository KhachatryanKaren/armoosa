import { useCompany } from '@/features/auth/session';
import { todayIn, useFormat } from '@/lib/format';

/** The time of today, and the day with the time before that. */
export function useMomentText() {
  const format = useFormat();
  const { timezone } = useCompany().company;
  return (moment: string) =>
    todayIn(timezone, new Date(moment)) === format.today
      ? format.time(moment)
      : format.moment(moment);
}
