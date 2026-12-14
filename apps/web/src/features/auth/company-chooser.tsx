'use client';

import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { Button } from '@/components/button';
import { Notice, Skeleton } from '@/components/feedback';
import { ApiError } from '@/lib/api-client';
import { useErrorText } from '@/lib/use-error-text';
import { AuthCard } from './auth-card';
import { useSession, useSignOut } from './session';

/** Sends a person to their company, or lets them choose between several. */
export function CompanyChooser() {
  const t = useTranslations('companies');
  const errorText = useErrorText();
  const router = useRouter();
  const signOut = useSignOut();
  const session = useSession();

  const companies = session.data?.companies;
  const only = companies?.length === 1 ? companies[0] : undefined;
  const signedOut = session.error instanceof ApiError && session.error.status === 401;

  useEffect(() => {
    if (signedOut) {
      router.replace('/login');
    } else if (only !== undefined) {
      router.replace(`/${only.slug}`);
    }
  }, [signedOut, only, router]);

  if (session.isError && !signedOut) {
    return <Notice tone="danger">{errorText(session.error)}</Notice>;
  }
  if (companies === undefined || only !== undefined) {
    return <Skeleton rows={4} />;
  }
  return (
    <AuthCard title={t('title')} {...(companies.length === 0 && { text: t('none') })}>
      <ul className="flex flex-col gap-2">
        {companies.map(({ id, slug, name, role }) => (
          <li key={id}>
            <Link
              href={`/${slug}`}
              className="border-line bg-surface hover:border-accent flex justify-between gap-4 rounded-md border px-4 py-3"
            >
              <span className="font-medium">{name}</span>
              <span className="text-muted">{t(`roles.${role}`)}</span>
            </Link>
          </li>
        ))}
      </ul>
      <Button variant="quiet" onClick={() => void signOut()}>
        {t('signOut')}
      </Button>
    </AuthCard>
  );
}
