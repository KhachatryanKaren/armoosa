import type { Colors } from './theme';

/** The website has a switch for light and dark, so its own colors are used. */
const colors: Colors = {
  canvas: 'var(--canvas)',
  surface: 'var(--surface)',
  line: 'var(--line)',
  ink: 'var(--ink)',
  muted: 'var(--muted)',
  accent: 'var(--accent)',
  accentInk: 'var(--accent-ink)',
  accentSoft: 'var(--accent-soft)',
  danger: 'var(--danger)',
  dangerSoft: 'var(--danger-soft)',
  warning: 'var(--warning)',
  warningSoft: 'var(--warning-soft)',
};

export const useColors = (): Colors => colors;

export const FONT: string | undefined = 'inherit';
