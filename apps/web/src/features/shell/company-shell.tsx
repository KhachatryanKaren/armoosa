'use client';

import type { Permission } from '@armoosa/domain';
import { Menu } from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Button } from '@/components/button';
import { EmptyState, Notice, Skeleton } from '@/components/feedback';
import { RouteMark } from '@/components/route-mark';
import { Sheet } from '@/components/sheet';
import { TwoStepGate } from '@/features/account/two-step-gate';
import { AlertCount } from '@/features/alerts/alert-count';
import { AlertToast } from '@/features/alerts/alert-toast';
import { CompanyContext, useSession, type CompanyContextValue } from '@/features/auth/session';
import { DriverPage } from '@/features/driver/driver-page';
import { LiveChanges } from '@/features/live/live-changes';
import { ApiError } from '@/lib/api-client';
import { useErrorText } from '@/lib/use-error-text';
import { AccountMenu } from './account-menu';
import { NavigationMenu } from './navigation-menu';

interface CompanyShellProps {
  readonly slug: string;
  readonly children: ReactNode;
}

/** Frame of every company page. The API checks access again on each request. */
export function CompanyShell({ slug, children }: CompanyShellProps) {
  const t = useTranslations('shell');
  const roles = useTranslations('companies.roles');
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
        <div className="min-h-dvh md:grid md:grid-cols-[16rem_1fr] print:block">
          <div className="border-line flex items-center justify-between gap-3 border-b px-4 py-2 md:hidden print:hidden">
            <span className="truncate font-semibold">{context.company.name}</span>
            <Button variant="quiet" className="-mr-2" onClick={() => setMenuOpen(true)}>
              <Menu aria-hidden className="size-5" />
              {t('menu')}
              <AlertCount />
            </Button>
          </div>
          <aside className="border-line bg-surface sticky top-0 hidden h-dvh flex-col border-r md:flex print:hidden">
            <div className="flex items-center gap-3 px-4 pt-5 pb-4">
              <span className="bg-accent text-accent-ink grid size-9 shrink-0 place-items-center rounded-lg">
                <RouteMark className="size-5" />
              </span>
              <div className="min-w-0">
                <p className="truncate font-semibold">{context.company.name}</p>
                <p className="text-muted truncate text-xs">{roles(context.company.role)}</p>
              </div>
            </div>
            <div className="flex-1 [scrollbar-color:var(--line)_transparent] overflow-y-auto [scrollbar-width:thin] px-3 pb-4">
              <NavigationMenu />
            </div>
            <div className="border-line border-t p-3">
              <AccountMenu />
            </div>
          </aside>
          {menuOpen && (
            <Sheet
              title={context.company.name}
              closeLabel={t('closeMenu')}
              onClose={() => setMenuOpen(false)}
            >
              <div className="flex flex-1 flex-col justify-between gap-6 overflow-y-auto p-4">
                <NavigationMenu onNavigate={() => setMenuOpen(false)} />
                <AccountMenu onNavigate={() => setMenuOpen(false)} />
              </div>
            </Sheet>
          )}
          <main className="min-w-0">{children}</main>
          <AlertToast />
          <LiveChanges />
        </div>
      </TwoStepGate>
    </CompanyContext>
  );
}
