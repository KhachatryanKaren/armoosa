'use client';

import { LogOut, Moon, Repeat, Sun } from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { Button } from '@/components/button';
import { useCompany, useSession, useSignOut } from '@/features/auth/session';
import { setTheme, useTheme } from '@/lib/theme';

export function AccountMenu() {
  const t = useTranslations('account');
  const theme = useTheme();
  const signOut = useSignOut();
  const { user } = useCompany();
  const severalCompanies = (useSession().data?.companies.length ?? 0) > 1;
  const nextTheme = theme === 'dark' ? 'light' : 'dark';

  return (
    <div className="border-line border-t pt-4">
      <p className="truncate font-medium">{`${user.firstName} ${user.lastName}`}</p>
      <p className="text-muted truncate text-xs">{user.email}</p>
      <div className="mt-2 -ml-2 flex">
        <Button
          variant="quiet"
          className="px-2.5"
          title={t(`theme.${nextTheme}`)}
          aria-label={t(`theme.${nextTheme}`)}
          onClick={() => setTheme(nextTheme)}
        >
          {theme === 'dark' ? (
            <Sun aria-hidden className="size-4" />
          ) : (
            <Moon aria-hidden className="size-4" />
          )}
        </Button>
        {severalCompanies && (
          <Link
            href="/"
            title={t('switch')}
            aria-label={t('switch')}
            className="text-muted hover:bg-accent-soft hover:text-ink inline-flex min-h-9 items-center rounded-md px-2.5"
          >
            <Repeat aria-hidden className="size-4" />
          </Link>
        )}
        <Button variant="quiet" className="px-2.5" onClick={() => void signOut()}>
          <LogOut aria-hidden className="size-4" />
          {t('signOut')}
        </Button>
      </div>
    </div>
  );
}
