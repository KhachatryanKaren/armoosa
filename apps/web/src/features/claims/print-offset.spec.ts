import { describe, expect, it } from 'vitest';
import { parseOffset } from './print-offset';

describe('parseOffset', () => {
  it('reads what was saved', () => {
    expect(parseOffset('1.5 -2')).toEqual({ right: 1.5, down: -2 });
  });

  it('is zero without a choice or with nonsense, and never far off the paper', () => {
    expect(parseOffset(null)).toEqual({ right: 0, down: 0 });
    expect(parseOffset('x')).toEqual({ right: 0, down: 0 });
    expect(parseOffset('99 -99')).toEqual({ right: 10, down: -10 });
  });
});
