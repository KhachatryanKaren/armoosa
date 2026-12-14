'use client';

import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { classes } from '@/components/classes';
import { useCompany } from '@/features/auth/session';
import { NAVIGATION } from './navigation';

/** The menu is drawn like a route: one line, and a stop for every page. */
export function NavigationMenu({ onNavigate }: { onNavigate?: () => void }) {
  const t = useTranslations('navigation');
  const pathname = usePathname();
  const { company, can } = useCompany();

  const groups = NAVIGATION.map((group) => ({
    ...group,
    items: group.items.filter(({ permission }) => permission === undefined || can(permission)),
  })).filter(({ items }) => items.length > 0);

  return (
    <nav aria-label={t('label')} className="flex flex-col gap-5">
      {groups.map(({ name, items }) => (
        <div key={name}>
          <p className="text-muted mb-1.5 text-xs font-medium">{t(`groups.${name}`)}</p>
          <ul className="before:bg-line relative before:absolute before:inset-y-4 before:left-1.5 before:w-0.5">
            {items.map(({ name: item }) => {
              const href = `/${company.slug}${item === 'dashboard' ? '' : `/${item}`}`;
              const active = pathname === href;
              return (
                <li key={item}>
                  <Link
                    href={href}
                    onClick={onNavigate}
                    aria-current={active ? 'page' : undefined}
                    className={classes(
                      'group relative flex min-h-9 items-center gap-3 rounded-md pr-3',
                      active ? 'font-semibold' : 'text-muted hover:text-ink',
                    )}
                  >
                    <span
                      aria-hidden
                      className={classes(
                        'border-canvas z-10 size-3.5 shrink-0 rounded-full border-2 transition-colors',
                        active ? 'bg-accent' : 'bg-line group-hover:bg-muted',
                      )}
                    />
                    {t(`items.${item}`)}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}
