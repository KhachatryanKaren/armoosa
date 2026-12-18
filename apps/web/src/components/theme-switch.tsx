'use client';

import { Monitor, Moon, Sun, type LucideIcon } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { setTheme, THEME_CHOICES, useThemeChoice, type ThemeChoice } from '@/lib/display';

const ICONS: Readonly<Record<ThemeChoice, LucideIcon>> = {
  system: Monitor,
  light: Sun,
  dark: Moon,
};

/** Light, dark, or the same as the rest of the computer. */
export function ThemeSwitch() {
  const t = useTranslations('theme');
  const chosen = useThemeChoice();
  return (
    <fieldset className="bg-line/60 flex w-fit rounded-full p-0.5 text-sm">
      <legend className="sr-only">{t('title')}</legend>
      {THEME_CHOICES.map((name) => {
        const Icon = ICONS[name];
        return (
          <label
            key={name}
            className="text-muted hover:text-ink has-checked:bg-surface has-checked:text-ink has-focus-visible:outline-accent flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1 has-checked:shadow-xs has-focus-visible:outline-2"
          >
            <input
              type="radio"
              name="theme"
              className="sr-only"
              checked={chosen === name}
              onChange={() => setTheme(name)}
            />
            <Icon aria-hidden className="size-3.5" />
            {t(name)}
          </label>
        );
      })}
    </fieldset>
  );
}
