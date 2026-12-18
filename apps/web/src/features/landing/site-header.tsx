import { CircleUserRound } from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { Logo } from '@/components/logo';
import { pill } from './pill';
import { SECTIONS } from './sections';

export function SiteHeader() {
  const t = useTranslations('landing');
  const app = useTranslations('app');
  return (
    <header className="mx-auto flex w-full max-w-6xl items-center gap-x-2 px-5 py-4 text-sm md:px-8">
      <Link href="/" aria-label={app('name')} className="mr-auto md:mr-8">
        <Logo />
      </Link>
      <nav aria-label={t('menu')} className="mr-auto hidden gap-7 md:flex">
        {SECTIONS.slice(1).map((name) => (
          <a key={name} href={`#${name}`} className="text-muted hover:text-ink transition-colors">
            {t(`nav.${name}`)}
          </a>
        ))}
      </nav>
      <Link
        href="/login"
        className="text-muted hover:text-ink flex min-h-9 items-center gap-1.5 px-2 whitespace-nowrap transition-colors"
      >
        <CircleUserRound aria-hidden className="size-4.5 max-sm:hidden" />
        {t('signIn')}
      </Link>
      <Link href="/register" className={pill('dark', 'min-h-9 px-3 sm:px-4')}>
        {t('registerShort')}
      </Link>
    </header>
  );
}
