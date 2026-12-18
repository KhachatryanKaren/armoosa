import { useSyncExternalStore } from 'react';
import { readStored, writeStored } from './browser-storage';
import {
  TEXT_SIZE_STORAGE_KEY,
  TEXT_SIZES,
  THEME_STORAGE_KEY,
  type TextSize,
} from './display-script';

/** `system`: the same as the computer or the phone, also when it changes in the evening. */
export const THEME_CHOICES = ['system', 'light', 'dark'] as const;
export type ThemeChoice = (typeof THEME_CHOICES)[number];
export type Theme = Exclude<ThemeChoice, 'system'>;

const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());
const systemIsDark = () => matchMedia('(prefers-color-scheme: dark)');

function subscribe(listener: () => void): () => void {
  if (listeners.size === 0) {
    systemIsDark().addEventListener('change', followSystem);
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      systemIsDark().removeEventListener('change', followSystem);
    }
  };
}

function choose(name: 'theme' | 'textSize', storageKey: string, value: string, chosen: string) {
  document.documentElement.dataset[name] = value;
  // Storage can be blocked. The choice then lasts until the page is closed.
  writeStored(storageKey, chosen);
  notify();
}

const currentTheme = (): Theme =>
  document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';

const themeOf = (choice: ThemeChoice): Theme => {
  if (choice !== 'system') return choice;
  return systemIsDark().matches ? 'dark' : 'light';
};

const currentChoice = (): ThemeChoice =>
  THEME_CHOICES.find((choice) => choice === readStored(THEME_STORAGE_KEY)) ?? 'system';

function followSystem(): void {
  document.documentElement.dataset.theme = themeOf(currentChoice());
  notify();
}

export const setTheme = (choice: ThemeChoice): void =>
  choose('theme', THEME_STORAGE_KEY, themeOf(choice), choice);
export const useThemeChoice = (): ThemeChoice =>
  useSyncExternalStore(subscribe, currentChoice, () => 'system');
export const useTheme = (): Theme => useSyncExternalStore(subscribe, currentTheme, () => 'light');

const currentTextSize = (): TextSize =>
  TEXT_SIZES.find((size) => size === document.documentElement.dataset.textSize) ?? 'normal';

/** Saved in this browser, because a person can need another size on another screen. */
export const setTextSize = (size: TextSize): void =>
  choose('textSize', TEXT_SIZE_STORAGE_KEY, size, size);
export const useTextSize = (): TextSize =>
  useSyncExternalStore(subscribe, currentTextSize, () => 'normal');
