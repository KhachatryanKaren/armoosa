'use client';

import { ArrowUp } from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { classes } from '@/components/classes';
import { Logo } from '@/components/logo';
import { pill } from './pill';
import { SECTIONS, type SectionName } from './sections';

/** After the header of the page has left the screen. */
const SHOWN_AFTER = 480;

/** Follows the visitor down the page, and says where they are. */
export function FloatingMenu() {
  const t = useTranslations('landing');
  const [isShown, setIsShown] = useState(false);
  const [current, setCurrent] = useState<SectionName>('overview');

  useEffect(() => {
    const look = () => {
      setIsShown(window.scrollY > SHOWN_AFTER);
      const line = window.innerHeight / 2;
      setCurrent(
        SECTIONS.findLast(
          (name) => (document.getElementById(name)?.getBoundingClientRect().top ?? line) < line,
        ) ?? 'overview',
      );
    };
    look();
    window.addEventListener('scroll', look, { passive: true });
    return () => window.removeEventListener('scroll', look);
  }, []);

  return (
    <div inert={!isShown}>
      <div
        className={classes(
          'border-line bg-surface/90 fixed inset-x-3 top-3 z-30 mx-auto flex max-w-272 items-center gap-1 rounded-2xl border px-4 py-2.5 shadow-lg shadow-black/5 backdrop-blur-xl transition duration-300 motion-reduce:transition-none',
          !isShown && '-translate-y-20 opacity-0',
        )}
      >
        <a href="#overview" className="mr-auto" aria-label={t('toTop')}>
          <Logo />
        </a>
        <nav aria-label={t('menu')} className="hidden gap-1 text-sm md:flex">
          {SECTIONS.map((name) => (
            <a
              key={name}
              href={`#${name}`}
              aria-current={name === current ? 'true' : undefined}
              className={classes(
                'rounded-full px-3 py-1.5 transition-colors',
                name === current ? 'bg-ink/8' : 'text-muted hover:text-ink',
              )}
            >
              {t(`nav.${name}`)}
            </a>
          ))}
        </nav>
        <Link href="/login" className={pill('primary', 'ml-2 min-h-8 px-4 text-sm')}>
          {t('signIn')}
        </Link>
      </div>
      <a
        href="#overview"
        aria-label={t('toTop')}
        title={t('toTop')}
        className={classes(
          'border-line bg-surface fixed right-5 bottom-5 z-30 grid size-11 place-items-center rounded-full border shadow-lg shadow-black/10 transition duration-300',
          !isShown && 'opacity-0',
        )}
      >
        <ArrowUp aria-hidden className="size-4.5" />
      </a>
    </div>
  );
}
