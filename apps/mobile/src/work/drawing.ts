import { SIGNATURE_SIZE } from '@armoosa/domain';

export interface Point {
  readonly x: number;
  readonly y: number;
}
export type Line = readonly Point[];

/** The most that the API accepts is 20,000 characters. A point needs at most 10. */
export const MOST_POINTS = 1900;

const within = (value: number, most: number) => Math.round(Math.min(Math.max(value, 0), most));

/** A place on the screen as a point of the drawing, whatever size the field has. */
export const toPoint = (x: number, y: number, width: number): Point => {
  const scale = SIGNATURE_SIZE.width / width;
  return {
    x: within(x * scale, SIGNATURE_SIZE.width),
    y: within(y * scale, SIGNATURE_SIZE.height),
  };
};

/** SVG path of the lines. A single dot becomes a very short line, so it stays visible. */
export const toPath = (lines: readonly Line[]): string =>
  lines
    .map(([first, ...rest]) => {
      if (first === undefined) {
        return '';
      }
      const next = rest.length === 0 ? [{ x: first.x, y: first.y }] : rest;
      return `M${first.x} ${first.y}${next.map(({ x, y }) => `L${x} ${y}`).join('')}`;
    })
    .join('');
