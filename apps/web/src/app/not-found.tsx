import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { buttonClasses } from '@/components/button';
import { EmptyState } from '@/components/feedback';

export default async function NotFound() {
  const t = await getTranslations('notFound');
  return (
    <main>
      <EmptyState title={t('title')} text={t('text')}>
        <Link href="/" className={buttonClasses('secondary', 'min-h-9 px-3.5')}>
          {t('home')}
        </Link>
      </EmptyState>
    </main>
  );
}
