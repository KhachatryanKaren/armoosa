import { describe, expect, it } from 'vitest';
import { scheduledDays, weekdayOf } from './schedules.js';

const plan = { weekdays: ['MON', 'WED', 'FRI'], validFrom: '2027-01-01', validTo: null };

describe('scheduledDays', () => {
  it('knows the weekday of a calendar day', () => {
    expect(weekdayOf('2027-01-18')).toBe('MON');
    expect(weekdayOf('2027-01-24')).toBe('SUN');
  });

  it('gives the chosen weekdays with both ends', () => {
    expect(scheduledDays(plan, '2027-01-18', '2027-01-25')).toEqual([
      '2027-01-18',
      '2027-01-20',
      '2027-01-22',
      '2027-01-25',
    ]);
  });

  it('stays inside the dates of the plan', () => {
    const short = { ...plan, validFrom: '2027-01-19', validTo: '2027-01-21' };
    expect(scheduledDays(short, '2027-01-01', '2027-02-01')).toEqual(['2027-01-20']);
    expect(scheduledDays(short, '2027-01-22', '2027-02-01')).toEqual([]);
  });

  it('does not skip a day when the clocks change', () => {
    const daily = { ...plan, weekdays: ['SAT', 'SUN', 'MON'] };
    expect(scheduledDays(daily, '2027-03-13', '2027-03-15')).toHaveLength(3);
    expect(scheduledDays(daily, '2027-11-06', '2027-11-08')).toHaveLength(3);
  });
});
