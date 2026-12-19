'use client';

import type { Permission } from '@armoosa/domain';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { EmptyState, Notice, Skeleton } from '@/components/feedback';
import { Sheet } from '@/components/sheet';
import { TwoStepGate } from '@/features/account/two-step-gate';
import { AlertToast } from '@/features/alerts/alert-toast';
import { CompanyContext, useSession, type CompanyContextValue } from '@/features/auth/session';
import { DriverPage } from '@/features/driver/driver-page';
import { LiveChanges } from '@/features/live/live-changes';
import { ApiError } from '@/lib/api-client';
import { useErrorText } from '@/lib/use-error-text';
import { NavigationMenu } from './navigation-menu';
import { SideBar } from './side-bar';
import { TopBar } from './top-bar';

interface CompanyShellProps {
  readonly slug: string;
  readonly children: ReactNode;
}

/** Frame of every company page. The API checks access again on each request. */
export function CompanyShell({ slug, children }: CompanyShellProps) {
  const t = useTranslations('shell');
  const errorText = useErrorText();
  const router = useRouter();
  const session = useSession();
  const [menuOpen, setMenuOpen] = useState(false);
  const signedOut = session.error instanceof ApiError && session.error.status === 401;

  useEffect(() => {
    if (signedOut) {
      router.replace('/login');
    }
  }, [signedOut, router]);

  const context = useMemo((): CompanyContextValue | null => {
    const company = session.data?.companies.find((candidate) => candidate.slug === slug);
    if (session.data === undefined || company === undefined) {
      return null;
    }
    const permissions = new Set<Permission>(company.permissions);
    return {
      user: session.data.user,
      company,
      can: (permission) => permissions.has(permission),
      path: (rest) => `/companies/${company.id}/${rest}`,
    };
  }, [session.data, slug]);

  if (session.isError && !signedOut && session.data === undefined) {
    return (
      <div className="mx-auto max-w-lg p-6">
        <Notice tone="danger">{errorText(session.error)}</Notice>
      </div>
    );
  }
  if (session.data === undefined || signedOut) {
    return <Skeleton rows={6} />;
  }
  if (context?.company.role === 'DRIVER') {
    return <DriverPage user={context.user} company={context.company} />;
  }
  if (context === null) {
    return (
      <EmptyState title={t('noCompany.title')} text={t('noCompany.text')}>
        <Link href="/companies" className="link">
          {t('toCompanies')}
        </Link>
      </EmptyState>
    );
  }

  return (
    <CompanyContext value={context}>
      <TwoStepGate
        companyName={context.company.name}
        needed={context.company.twoStepRequired && !context.user.twoStep}
      >
        <div className="flex min-h-dvh print:block">
          <SideBar />
          {menuOpen && (
            <Sheet
              variant="side"
              title={context.company.name}
              closeLabel={t('closeMenu')}
              onClose={() => setMenuOpen(false)}
            >
              <div className="flex-1 overflow-y-auto p-4">
                <NavigationMenu onNavigate={() => setMenuOpen(false)} />
              </div>
            </Sheet>
          )}
          <div className="flex min-w-0 flex-1 flex-col">
            <TopBar onMenu={() => setMenuOpen(true)} />
            <main className="flex min-w-0 flex-1 flex-col print:block">{children}</main>
          </div>
          <AlertToast />
          <LiveChanges />
        </div>
      </TwoStepGate>
    </CompanyContext>
  );
}
