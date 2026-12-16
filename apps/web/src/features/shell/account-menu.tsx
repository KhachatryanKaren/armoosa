'use client';

import { ArrowLeftRight, LogOut, Moon, Sun } from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { Button } from '@/components/button';
import { useCompany, useSession, useSignOut } from '@/features/auth/session';
import { setTheme, useTheme } from '@/lib/display';

export function AccountMenu({ onNavigate }: { onNavigate?: () => void }) {
  const t = useTranslations('account');
  const theme = useTheme();
  const signOut = useSignOut();
  const { user, company } = useCompany();
  const severalCompanies = (useSession().data?.companies.length ?? 0) > 1;
  const nextTheme = theme === 'dark' ? 'light' : 'dark';
  const ThemeIcon = theme === 'dark' ? Sun : Moon;

  return (
    <div className="flex flex-col gap-3">
      <Link
        href={`/${company.slug}/account`}
        title={t('open')}
        {...(onNavigate && { onClick: onNavigate })}
        className="hover:bg-canvas flex items-center gap-3 rounded-md px-1 py-1 transition-colors"
      >
        <span
          aria-hidden
          className="bg-accent-soft text-accent grid size-9 shrink-0 place-items-center rounded-full font-semibold"
        >
          {`${user.firstName.charAt(0)}${user.lastName.charAt(0)}`.toUpperCase()}
        </span>
        <div className="min-w-0">
          <p className="truncate font-medium">{`${user.firstName} ${user.lastName}`}</p>
          <p className="text-muted truncate text-xs">{user.email}</p>
        </div>
      </Link>
      <div className="flex gap-2">
        <Button className="flex-1" onClick={() => void signOut()}>
          <LogOut aria-hidden className="size-4" />
          {t('signOut')}
        </Button>
        {severalCompanies && (
          <Link
            href="/companies"
            title={t('switch')}
            aria-label={t('switch')}
            className="border-line bg-surface hover:bg-canvas grid size-9 shrink-0 place-items-center rounded-md border transition-colors"
          >
            <ArrowLeftRight aria-hidden className="size-4" />
          </Link>
        )}
        <Button
          iconOnly
          title={t(`theme.${nextTheme}`)}
          aria-label={t(`theme.${nextTheme}`)}
          onClick={() => setTheme(nextTheme)}
        >
          <ThemeIcon aria-hidden className="size-4" />
        </Button>
      </div>
    </div>
  );
}
