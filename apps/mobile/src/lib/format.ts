import { breaksInOrder } from '@armoosa/domain';

/** Times on the clock of the company, also when the phone is set to another timezone. */
export const formatTime = (moment: string, timeZone: string): string =>
  new Date(moment).toLocaleTimeString('en-US', { timeZone, hour: 'numeric', minute: '2-digit' });

/** With the day, for things that can be older. */
export const formatMoment = (moment: string, timeZone: string): string =>
  new Date(moment).toLocaleString('en-US', {
    timeZone,
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });

/** A planned clock time like `14:30`, without a day. */
export const formatClock = (time: string): string => formatTime(`2000-01-01T${time}:00Z`, 'UTC');

/** The planned breaks of a run, or `null` without any. */
export const breaksText = ({
  startTime,
  breaks,
}: {
  readonly startTime: string;
  readonly breaks: readonly string[];
}): string | null =>
  breaksInOrder(startTime, breaks)
    .map(({ from, to }) => `${formatClock(from)} – ${formatClock(to)}`)
    .join(', ') || null;

/** A calendar day, so no timezone may move it. */
export const formatDay = (day: string): string =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString('en-US', {
    timeZone: 'UTC',
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });
