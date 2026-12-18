import { describe, expect, it } from 'vitest';
import { agoText } from './format';

describe('how long ago something was', () => {
  it('uses the largest useful unit, also for the future', () => {
    const now = Date.parse('2026-12-18T12:00:00Z');
    const text = (moment: string) => agoText('en', moment, now);
    expect(text('2026-12-18T12:00:20Z')).toBe('this minute');
    expect(text('2026-12-18T11:15:00Z')).toBe('45 minutes ago');
    expect(text('2026-12-18T12:20:00Z')).toBe('in 20 minutes');
    expect(text('2026-12-17T17:00:00Z')).toBe('19 hours ago');
    expect(text('2026-12-16T11:00:00Z')).toBe('2 days ago');
  });
});
