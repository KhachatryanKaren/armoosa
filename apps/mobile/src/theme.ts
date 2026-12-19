import { useColorScheme } from 'react-native';

/** The same colors as the office website. */
const light = {
  canvas: '#f4f4f5',
  surface: '#ffffff',
  line: '#dfdfe3',
  ink: '#18181b',
  muted: '#5f5f69',
  accent: '#27272a',
  accentInk: '#ffffff',
  accentSoft: '#e8e8eb',
  danger: '#b3261e',
  dangerSoft: '#fbe9e7',
  warning: '#855300',
  warningSoft: '#fcefd6',
};
export type Colors = typeof light;

const dark: Colors = {
  canvas: '#111113',
  surface: '#1b1b1e',
  line: '#333338',
  ink: '#ededf0',
  muted: '#a3a3ad',
  accent: '#e6e6ea',
  accentInk: '#18181b',
  accentSoft: '#2d2d32',
  danger: '#ff9b91',
  dangerSoft: '#3d1d1a',
  warning: '#f2bd62',
  warningSoft: '#3a2b10',
};

/** The font of the phone. */
export const FONT: string | undefined = undefined;

export const useColors = (): Colors => (useColorScheme() === 'dark' ? dark : light);
