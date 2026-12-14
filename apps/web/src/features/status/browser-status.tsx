'use client';

import { useEffect, useState } from 'react';
import { BROWSER_API_PATH } from '@/lib/api-url';
import { getSystemStatus, type SystemStatus } from './get-system-status';
import { StatusList } from './status-list';

export function BrowserStatus({ title }: { readonly title: string }) {
  const [status, setStatus] = useState<SystemStatus>();

  useEffect(() => {
    let active = true;
    void getSystemStatus(BROWSER_API_PATH).then((result) => {
      if (active) {
        setStatus(result);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  return <StatusList title={title} status={status} />;
}
