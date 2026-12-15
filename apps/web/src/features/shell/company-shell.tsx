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
import { CompanyContext, useSession, type CompanyContextValue } from '@/features/auth/session';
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
  if (context === null || context.company.role === 'DRIVER') {
    const reason = context === null ? 'noCompany' : 'driver';
    return (
      <EmptyState title={t(`${reason}.title`)} text={t(`${reason}.text`)}>
        <Link href="/" className="text-accent font-medium underline">
          {t('toCompanies')}
        </Link>
      </EmptyState>
    );
  }

  return (
    <CompanyContext value={context}>
      <div className="min-h-dvh md:grid md:grid-cols-[15rem_1fr]">
        <div className="border-line flex items-center justify-between gap-3 border-b px-4 py-2 md:hidden">
          <span className="truncate font-semibold">{context.company.name}</span>
          <Button variant="quiet" className="-mr-2 px-2.5" onClick={() => setMenuOpen(true)}>
            <Menu aria-hidden className="size-5" />
            {t('menu')}
          </Button>
        </div>
        <aside className="border-line sticky top-0 hidden h-dvh flex-col justify-between gap-6 overflow-y-auto [scrollbar-width:thin] border-r p-5 md:flex">
          <div className="flex flex-col gap-7">
            <p className="flex items-center gap-2.5 font-semibold">
              <RouteMark className="text-accent size-5 shrink-0" />
              <span className="truncate">{context.company.name}</span>
            </p>
            <NavigationMenu />
          </div>
          <AccountMenu />
        </aside>
        {menuOpen && (
          <Sheet
            title={context.company.name}
            closeLabel={t('closeMenu')}
            onClose={() => setMenuOpen(false)}
          >
            <div className="flex flex-1 flex-col justify-between gap-6 overflow-y-auto p-5">
              <NavigationMenu onNavigate={() => setMenuOpen(false)} />
              <AccountMenu />
            </div>
          </Sheet>
        )}
        <main className="min-w-0">{children}</main>
      </div>
    </CompanyContext>
  );
}
