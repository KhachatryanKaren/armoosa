'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { SESSION_KEY, useCompany } from '@/features/auth/session';
import { BROWSER_API_PATH } from '@/lib/api-url';
import { watchFeed } from './shared-feed';

/** Pages that show the work of now. An open form is not among them, so nobody loses their input. */
const LIVE = ['board', 'trips', 'alerts', 'overview'];

/** Shows the changes of other people at once. Without it the board and the alerts still ask regularly. */
export function LiveChanges() {
  const client = useQueryClient();
  const { company } = useCompany();

  useEffect(() => {
    // Old browsers, and addresses without https.
    if (!('locks' in navigator)) {
      return;
    }
    const base = `/companies/${company.id}`;
    const live = new Set<unknown>(LIVE.map((name) => `${base}/${name}`));
    return watchFeed(
      `${BROWSER_API_PATH}${base}/changes`,
      () => void client.invalidateQueries({ predicate: ({ queryKey: [key] }) => live.has(key) }),
      () => client.refetchQueries({ queryKey: SESSION_KEY }),
    );
  }, [client, company.id]);

  return null;
}
