import { getTranslations } from 'next-intl/server';
import { connection } from 'next/server';
import { BrowserStatus } from '@/features/status/browser-status';
import { getSystemStatus } from '@/features/status/get-system-status';
import { StatusList } from '@/features/status/status-list';
import { serverApiUrl } from '@/lib/api-url';

export default async function StartPage() {
  await connection();
  const [t, status] = await Promise.all([
    getTranslations('start'),
    getSystemStatus(serverApiUrl()),
  ]);

  return (
    <main className="mx-auto flex min-h-screen max-w-xl flex-col justify-center gap-4 p-6">
      <h1 className="text-3xl font-semibold">{t('heading')}</h1>
      <p className="text-slate-600 dark:text-slate-400">{t('intro')}</p>
      <StatusList title={t('fromServer')} status={status} />
      <BrowserStatus title={t('fromBrowser')} />
    </main>
  );
}
