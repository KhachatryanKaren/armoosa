import { useTranslations } from 'next-intl';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { ThemeSwitch } from '@/components/theme-switch';
import { SECTIONS } from './sections';

const PARAGRAPHS = ['what', 'day', 'drivers', 'billing'] as const;
const ACCOUNT = { signIn: '/login', register: '/register', forgot: '/forgot-password' } as const;

/** Links to the terms and the privacy policy belong here as soon as these texts exist. */
export function SiteFooter() {
  const t = useTranslations('landing');
  const app = useTranslations('app');
  const name = app('name');
  const link = 'text-muted hover:text-ink hover:underline';
  return (
    <footer className="bg-canvas text-xs">
      <div className="mx-auto max-w-5xl px-5 md:px-8">
        <div className="grid gap-x-16 gap-y-10 py-12 md:grid-cols-[1fr_auto_auto]">
          <div className="max-w-2xl">
            <h2 className="font-semibold">{t('about.title', { name })}</h2>
            {PARAGRAPHS.map((part) => (
              <p key={part} className="text-muted mt-3 leading-relaxed text-pretty">
                {t(`about.${part}`, { name })}
              </p>
            ))}
          </div>
          <Links title={t('footer.page')}>
            {SECTIONS.map((section) => (
              <a key={section} href={`#${section}`} className={link}>
                {t(`nav.${section}`)}
              </a>
            ))}
          </Links>
          <Links title={t('footer.account')}>
            {(['signIn', 'register', 'forgot'] as const).map((page) => (
              <Link key={page} href={ACCOUNT[page]} className={link}>
                {t(page)}
              </Link>
            ))}
          </Links>
        </div>
        <div className="border-line flex flex-wrap items-center justify-between gap-4 border-t pt-5 pb-20 xl:pb-5">
          <p className="text-muted">
            {t('footer.copyright', { year: String(new Date().getFullYear()), name })}
          </p>
          <ThemeSwitch />
        </div>
      </div>
    </footer>
  );
}

function Links({ title, children }: { title: string; children: ReactNode }) {
  return (
    <nav aria-label={title} className="flex flex-col items-start gap-2.5">
      <h2 className="font-semibold">{title}</h2>
      {children}
    </nav>
  );
}
