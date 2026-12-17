'use client';

import { overviewSchema } from '@armoosa/contracts';
import type { OverviewBox } from '@armoosa/domain';
import { useQuery } from '@tanstack/react-query';
import { LayoutDashboard } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/button';
import { EmptyState, Notice, Skeleton } from '@/components/feedback';
import { Page, Panel } from '@/components/layout';
import { useCompany } from '@/features/auth/session';
import { api } from '@/lib/api-client';
import { useFormat } from '@/lib/format';
import { useErrorText } from '@/lib/use-error-text';
import { ArrangeBoxes } from './arrange-boxes';
import { Boxes, isAvailable } from './boxes';
import { FirstSteps } from './first-steps';

export function Dashboard() {
  const t = useTranslations('dashboard');
  const errorText = useErrorText();
  const format = useFormat();
  const { path, user } = useCompany();
  const url = path('overview');
  const { data: overview, error } = useQuery({
    queryKey: [url],
    queryFn: () => api.get(url, overviewSchema),
  });
  /** While the person arranges the page. It shows the result at once. */
  const [draft, setDraft] = useState<readonly OverviewBox[] | null>(null);

  const boxes = draft ?? overview?.boxes ?? [];
  const isEmpty =
    overview !== undefined &&
    !boxes.some(({ name, isShown }) => isShown && isAvailable(name, overview));
  return (
    <Page
      title={t('title', { name: user.firstName })}
      text={format.day(format.today)}
      actions={
        overview !== undefined &&
        draft === null && (
          <Button onClick={() => setDraft(overview.boxes)}>
            <LayoutDashboard aria-hidden className="size-4" />
            {t('arrange.open')}
          </Button>
        )
      }
    >
      {error !== null && <Notice tone="danger">{errorText(error)}</Notice>}
      {overview === undefined && error === null && <Skeleton />}
      {overview !== undefined && draft !== null && (
        <ArrangeBoxes
          overview={overview}
          boxes={draft}
          onChange={setDraft}
          onClose={() => setDraft(null)}
        />
      )}
      {overview?.firstSteps !== undefined && overview.firstSteps.length > 0 && draft === null && (
        <FirstSteps steps={overview.firstSteps} />
      )}
      {isEmpty && (
        <Panel>
          <EmptyState title={t('allHidden')} text={t('allHiddenText')} />
        </Panel>
      )}
      {overview !== undefined && <Boxes boxes={boxes} overview={overview} />}
    </Page>
  );
}
