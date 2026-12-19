import { describe, expect, it } from 'vitest';
import { timezones } from './timezones';

describe('time zones', () => {
  it('start with the United States and never come twice', () => {
    const { near, others } = timezones('America/Los_Angeles');
    expect(near[0]).toBe('America/New_York');
    expect(near).toHaveLength(7);
    expect(others).toContain('Asia/Yerevan');
    expect(others).not.toContain('America/Los_Angeles');
  });

  it('keep a saved one from another country in sight', () => {
    const { near, others } = timezones('Asia/Yerevan');
    expect(near.at(-1)).toBe('Asia/Yerevan');
    expect(others).not.toContain('Asia/Yerevan');
  });
});
