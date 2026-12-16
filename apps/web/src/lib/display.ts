import { useSyncExternalStore } from 'react';
import {
  TEXT_SIZE_STORAGE_KEY,
  TEXT_SIZES,
  THEME_STORAGE_KEY,
  type TextSize,
} from './display-script';

export type Theme = 'light' | 'dark';

const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function choose(name: 'theme' | 'textSize', storageKey: string, value: string): void {
  document.documentElement.dataset[name] = value;
  try {
    localStorage.setItem(storageKey, value);
  } catch {
    // Storage can be blocked. The choice then lasts until the page is closed.
  }
  listeners.forEach((listener) => listener());
}

const currentTheme = (): Theme =>
  document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';

export const setTheme = (theme: Theme): void => choose('theme', THEME_STORAGE_KEY, theme);
export const useTheme = (): Theme => useSyncExternalStore(subscribe, currentTheme, () => 'light');

const currentTextSize = (): TextSize =>
  TEXT_SIZES.find((size) => size === document.documentElement.dataset.textSize) ?? 'normal';

/** Saved in this browser, because a person can need another size on another screen. */
export const setTextSize = (size: TextSize): void =>
  choose('textSize', TEXT_SIZE_STORAGE_KEY, size);
export const useTextSize = (): TextSize =>
  useSyncExternalStore(subscribe, currentTextSize, () => 'normal');
