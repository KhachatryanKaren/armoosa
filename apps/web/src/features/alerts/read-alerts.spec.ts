import { describe, expect, it } from 'vitest';
import { keptReads } from './read-alerts';

describe('alerts that were read', () => {
  it('stay read while they are open, and are forgotten when they are over', () => {
    expect(keptReads(['late', 'over'], ['late', 'new', 'other'], ['new'])).toEqual(['late', 'new']);
    expect(keptReads([''], ['late'], [])).toEqual([]);
  });
});
