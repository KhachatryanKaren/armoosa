import { describe, expect, it } from 'vitest';
import { breakProblem, breaksInOrder, sortBreaks } from './breaks.js';

describe('breaks of a run', () => {
  it.each([
    ['07:00', '15:00', [], null],
    ['07:00', '15:00', ['12:00-12:30', '09:00-09:15'], null],
    ['07:00', '15:00', ['12:00-12:30', '12:30-12:45'], null],
    ['07:00', '15:00', ['07:00-07:30', '14:30-15:00'], null],
    ['19:00', '03:00', ['23:45-00:15', '01:00-01:30'], null],
    ['00:00', '00:00', ['23:00-00:00'], null],
    ['07:00', '15:00', ['12:00-'], 'break_incomplete'],
    ['07:00', '15:00', ['25:00-26:00'], 'break_incomplete'],
    ['07:00', '15:00', ['14:30-15:30'], 'break_outside_hours'],
    ['07:00', '15:00', ['06:00-06:30'], 'break_outside_hours'],
    ['07:00', '15:00', ['12:30-12:00'], 'break_outside_hours'],
    ['07:00', '15:00', ['12:00-12:00'], 'break_outside_hours'],
    ['19:00', '03:00', ['12:00-12:30'], 'break_outside_hours'],
    ['07:00', '15:00', ['12:00-12:30', '12:15-12:45'], 'breaks_overlap'],
    ['07:00', '15:00', ['12:00-12:30', '12:00-12:30'], 'breaks_overlap'],
  ])('from %s to %s with %j: %s', (start, end, breaks, problem) => {
    expect(breakProblem(start, end, breaks)).toBe(problem);
  });

  it('are in the order of the night', () => {
    expect(breaksInOrder('19:00', ['01:00-01:30', '22:00-22:15'])).toEqual([
      { from: '22:00', to: '22:15' },
      { from: '01:00', to: '01:30' },
    ]);
    expect(sortBreaks('19:00', ['01:00-01:30', '22:00-22:15'])).toEqual([
      '22:00-22:15',
      '01:00-01:30',
    ]);
  });
});
