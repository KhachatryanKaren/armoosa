import { getTranslations } from 'next-intl/server';
import { connection } from 'next/server';
import { isApiReachable } from '@/lib/api';

export default async function StartPage() {
  await connection();
  const [t, apiReachable] = await Promise.all([getTranslations('start'), isApiReachable()]);

  return (
    <main className="mx-auto flex min-h-screen max-w-xl flex-col justify-center gap-4 p-6">
      <h1 className="text-3xl font-semibold">{t('heading')}</h1>
      <p className="text-slate-600 dark:text-slate-400">{t('intro')}</p>
      <p>
        {t('apiLabel')}: <strong>{apiReachable ? t('apiUp') : t('apiDown')}</strong>
      </p>
    </main>
  );
}
