'use client';

import { PanelLeftClose, PanelLeftOpen, Search } from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { classes } from '@/components/classes';
import { RouteMark } from '@/components/route-mark';
import { useCompany } from '@/features/auth/session';
import { NavigationMenu, usePages } from './navigation-menu';

const NARROW_KEY = 'menu-narrow';

function readNarrow(): boolean {
  try {
    return localStorage.getItem(NARROW_KEY) === 'yes';
  } catch {
    return false;
  }
}

/** The menu on the left of a wide screen. It can be made narrow, and it finds a page by name. */
export function SideBar() {
  const t = useTranslations('navigation');
  const app = useTranslations('app');
  const router = useRouter();
  const { company } = useCompany();
  const pages = usePages();
  const field = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState('');
  const [chosen, setChosen] = useState<boolean | null>(null);
  const narrow = chosen ?? (typeof window !== 'undefined' && readNarrow());

  const setNarrow = (next: boolean) => {
    setChosen(next);
    try {
      localStorage.setItem(NARROW_KEY, next ? 'yes' : 'no');
    } catch {
      // Storage can be blocked. The choice then lasts until the page is closed.
    }
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setChosen(false);
        // The field appears first when the menu was narrow.
        setTimeout(() => field.current?.focus());
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  const first = pages
    .flatMap(({ items }) => items)
    .find(({ label }) => label.toLowerCase().includes(search.trim().toLowerCase()));
  const Toggle = narrow ? PanelLeftOpen : PanelLeftClose;

  return (
    <aside
      suppressHydrationWarning
      className={classes(
        'border-line bg-surface sticky top-0 hidden h-dvh shrink-0 flex-col border-r md:flex print:hidden',
        narrow ? 'w-16' : 'w-61',
      )}
    >
      <div
        className={classes(
          'border-line flex h-14 shrink-0 items-center border-b',
          narrow ? 'justify-center' : 'justify-between pr-3 pl-5',
        )}
      >
        {!narrow && (
          <Link href={`/${company.slug}`} className="flex items-center gap-2">
            <span className="bg-accent text-accent-ink grid size-7 place-items-center rounded-md">
              <RouteMark className="size-4.5" />
            </span>
            <span className="text-accent text-base font-bold tracking-[0.14em] uppercase">
              {app('name')}
            </span>
          </Link>
        )}
        <button
          type="button"
          title={t(narrow ? 'expand' : 'collapse')}
          aria-label={t(narrow ? 'expand' : 'collapse')}
          className="text-muted hover:bg-canvas hover:text-ink grid size-9 place-items-center rounded-lg"
          onClick={() => setNarrow(!narrow)}
        >
          <Toggle aria-hidden className="size-4.5" />
        </button>
      </div>
      {!narrow && (
        <form
          role="search"
          className="relative px-3 pt-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (first !== undefined) {
              setSearch('');
              router.push(first.href);
            }
          }}
        >
          <Search aria-hidden className="text-muted absolute top-6.5 left-6 size-4" />
          <input
            ref={field}
            type="search"
            aria-label={t('search')}
            placeholder={t('search')}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            onKeyDown={(event) => event.key === 'Escape' && setSearch('')}
            className="border-line bg-surface placeholder:text-muted min-h-9 w-full rounded-lg border pr-14 pl-9"
          />
          {search === '' && (
            <kbd className="border-line text-muted absolute top-6 right-5 rounded border px-1.5 font-mono text-[0.6875rem] leading-5">
              Ctrl K
            </kbd>
          )}
        </form>
      )}
      <div
        className={classes(
          'flex-1 [scrollbar-color:var(--line)_transparent] overflow-y-auto [scrollbar-width:thin] py-4',
          narrow ? 'px-2.5' : 'px-3',
        )}
      >
        <NavigationMenu narrow={narrow} search={search} />
      </div>
    </aside>
  );
}
