'use client';

import type { Session, SessionCompany } from '@armoosa/contracts';
import { useQueryClient } from '@tanstack/react-query';
import dynamic from 'next/dynamic';
import { useCallback, useMemo } from 'react';
import { Skeleton } from '@/components/feedback';
import { SESSION_KEY, useSignOut } from '@/features/auth/session';
import { watchFeed } from '@/features/live/shared-feed';
import { BROWSER_API_PATH } from '@/lib/api-url';

// The screens read what is saved in this browser, so the server cannot draw them.
const DriverWeb = dynamic(() => import('@armoosa/mobile/web').then((module) => module.DriverWeb), {
  ssr: false,
  loading: () => <Skeleton rows={6} />,
});

/** The driver app inside the website, as wide as a phone. */
export function DriverPage({ user, company }: { user: Session['user']; company: SessionCompany }) {
  const client = useQueryClient();
  const signOut = useSignOut();
  const account = useMemo(
    () => ({ userId: user.id, companyId: company.id, companyName: company.name }),
    [user.id, company.id, company.name],
  );
  const watchOffice = useCallback(
    (onChange: () => void) =>
      watchFeed(`${BROWSER_API_PATH}/companies/${company.id}/driver/changes`, onChange, () =>
        client.refetchQueries({ queryKey: SESSION_KEY }),
      ),
    [client, company.id],
  );
  return (
    <div className="border-line mx-auto flex h-dvh max-w-md flex-col sm:border-x">
      <DriverWeb
        key={`${account.companyId}:${account.userId}`}
        account={account}
        watchOffice={watchOffice}
        onEnded={() => void client.invalidateQueries({ queryKey: SESSION_KEY })}
        signOut={signOut}
      />
    </div>
  );
}
