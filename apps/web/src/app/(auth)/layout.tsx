import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { RouteMark } from '@/components/route-mark';

export default async function AuthLayout({ children }: LayoutProps<'/'>) {
  const t = await getTranslations('app');
  return (
    <div className="grid min-h-dvh grid-rows-[auto_1fr] md:grid-cols-[minmax(16rem,2fr)_3fr] md:grid-rows-1">
      <aside className="bg-accent-soft text-ink flex flex-col justify-between gap-10 p-6 md:p-10">
        <Link href="/" className="flex items-center gap-2.5 self-start font-semibold">
          <RouteMark className="text-accent size-6" />
          {t('title')}
        </Link>
        <p className="hidden max-w-xs text-2xl leading-snug font-medium text-balance md:block">
          {t('promise')}
        </p>
      </aside>
      <main className="bg-surface flex items-center justify-center p-6">{children}</main>
    </div>
  );
}
