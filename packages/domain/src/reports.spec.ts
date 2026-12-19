import { describe, expect, it } from 'vitest';
import { daysOf, debtAge, runHours } from './reports.js';

describe('reports', () => {
  it('counts the first and the last day', () => {
    expect(daysOf('2026-12-15', '2026-12-15')).toBe(1);
    expect(daysOf('2026-10-01', '2026-12-31')).toBe(92);
  });

  it('counts the hours of a run, also over midnight', () => {
    expect(runHours('06:00', '14:30')).toBe(8.5);
    expect(runHours('22:00', '02:00')).toBe(4);
    expect(runHours('08:00', '08:00')).toBe(24);
  });

  it.each([
    ['2026-12-20', 'notDue'],
    ['2026-12-17', 'notDue'],
    ['2026-12-16', 'late30'],
    ['2026-11-17', 'late30'],
    ['2026-11-16', 'late60'],
    ['2026-10-18', 'late60'],
    ['2026-10-17', 'late90'],
    ['2026-09-18', 'late90'],
    ['2026-09-17', 'lateMore'],
  ])('knows how late money is that was due on %s', (dueOn, age) => {
    expect(debtAge(dueOn, '2026-12-17')).toBe(age);
  });
});
