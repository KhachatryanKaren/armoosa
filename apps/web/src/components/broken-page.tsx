'use client';

import { useTranslations } from 'next-intl';
import { useEffect } from 'react';
import { reportError } from '@/lib/error-report';
import { Button } from './button';
import { EmptyState } from './feedback';

/** Takes the place of a page that cannot be shown. The menu around it still works. */
export function BrokenPage({ error }: { error: unknown }) {
  const t = useTranslations('broken');
  useEffect(() => reportError(error), [error]);
  return (
    <main>
      <EmptyState title={t('title')} text={t('text')}>
        {/* A full reload also helps when the website was updated while this tab was open. */}
        <Button variant="primary" onClick={() => window.location.reload()}>
          {t('reload')}
        </Button>
      </EmptyState>
    </main>
  );
}
