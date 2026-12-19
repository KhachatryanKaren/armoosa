import { expect, it } from 'vitest';
import { bySeverity, PROBLEM_SEVERITY, PROBLEM_TYPES } from './problems.js';

it('puts the most serious problem first', () => {
  const sorted = PROBLEM_TYPES.map((type) => ({ type, severity: PROBLEM_SEVERITY[type] })).sort(
    bySeverity,
  );
  expect(sorted.map(({ type }) => type)).toEqual([
    'COLLISION',
    'MEDICAL_EMERGENCY',
    'BREAKDOWN',
    'DRIVER_ABSENT',
    'DELAY',
    'OTHER',
  ]);
});
