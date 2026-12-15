import { useColorScheme } from 'react-native';

/** The same colors as the office website. */
const light = {
  canvas: '#f3f6f4',
  surface: '#ffffff',
  line: '#d9e1dc',
  ink: '#14201b',
  muted: '#566860',
  accent: '#0b6b4f',
  accentInk: '#ffffff',
  accentSoft: '#e0f0e9',
  danger: '#b3261e',
  dangerSoft: '#fbe9e7',
  warning: '#855300',
  warningSoft: '#fcefd6',
};
export type Colors = typeof light;

const dark: Colors = {
  canvas: '#0d1311',
  surface: '#151d1a',
  line: '#2a3731',
  ink: '#e7eeea',
  muted: '#9aaba2',
  accent: '#56c79c',
  accentInk: '#06231a',
  accentSoft: '#17352a',
  danger: '#ff9b91',
  dangerSoft: '#3d1d1a',
  warning: '#f2bd62',
  warningSoft: '#3a2b10',
};

/** The font of the phone. */
export const FONT: string | undefined = undefined;

export const useColors = (): Colors => (useColorScheme() === 'dark' ? dark : light);
