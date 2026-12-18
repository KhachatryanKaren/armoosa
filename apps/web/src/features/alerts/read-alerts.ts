import { useCompany } from '@/features/auth/session';
import { readStored, useStored, writeStored } from '@/lib/browser-storage';
import { alertKey, useMyOpenAlerts } from './queries';

/** What was read and is still open, with the new ones. Alerts that are over are forgotten. */
export function keptReads(
  read: readonly string[],
  open: readonly string[],
  added: readonly string[],
): readonly string[] {
  const known = new Set([...read, ...added]);
  return open.filter((key) => known.has(key));
}

/**
 * Which open alerts this person has not seen yet in this browser. Reading only clears the bell:
 * the alert stays open everywhere until the trip goes on or somebody takes care of it.
 */
export function useUnreadAlerts() {
  const { company, user } = useCompany();
  const place = `alerts-read:${company.id}:${user.id}`;
  const stored = useStored(place);
  const open = useMyOpenAlerts().map((alert) => ({ alert, key: alertKey(alert) }));
  const read = new Set(stored?.split('\n'));
  const save = (added: readonly string[]) =>
    writeStored(
      place,
      // Another tab may have saved more since this one was drawn.
      keptReads(
        (readStored(place) ?? '').split('\n'),
        open.map(({ key }) => key),
        added,
      ).join('\n'),
    );
  return {
    rows: open.map(({ alert, key }) => ({ alert, key, isUnread: !read.has(key) })),
    count: open.filter(({ key }) => !read.has(key)).length,
    markRead: (key: string) => save([key]),
    markAllRead: () => save(open.map(({ key }) => key)),
  };
}
