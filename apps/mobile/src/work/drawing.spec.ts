import { signatureSchema } from '@armoosa/contracts';
import { describe, expect, it } from 'vitest';
import { MOST_POINTS, toPath, toPoint } from './drawing';

const accepts = (drawing: string) =>
  signatureSchema.safeParse({ signer: 'PASSENGER', name: 'Rose', drawing }).success;

describe('drawing', () => {
  it('has the same size on every phone', () => {
    expect(toPoint(150, 60, 300)).toEqual({ x: 500, y: 200 });
    expect(toPoint(-5, 900, 300)).toEqual({ x: 0, y: 400 });
  });

  it('makes a path that the API accepts', () => {
    const path = toPath([
      [
        { x: 1, y: 2 },
        { x: 3, y: 4 },
      ],
      [{ x: 5, y: 6 }],
    ]);
    expect(path).toBe('M1 2L3 4M5 6L5 6');
    expect(accepts(path)).toBe(true);
    expect(accepts(toPath([]))).toBe(false);
    const longest = Array.from({ length: MOST_POINTS }, () => ({ x: 1000, y: 400 }));
    expect(accepts(toPath([longest]))).toBe(true);
  });
});
