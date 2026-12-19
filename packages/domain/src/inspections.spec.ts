import { describe, expect, it } from 'vitest';
import { inspectionItems, startProblem } from './inspections.js';

describe('vehicle checks', () => {
  it('leaves out what a vehicle without a lift does not have, and keeps the choice', () => {
    expect(inspectionItems(false, ['HORN', 'LIFT', 'WHEELCHAIR_STRAPS'])).toEqual(['HORN']);
    expect(inspectionItems(true, ['HORN', 'LIFT'])).toEqual(['HORN', 'LIFT']);
  });

  it('says why a shift cannot start yet', () => {
    const run = { needsCheck: true, isChecked: false, isUnsafe: false };
    expect(startProblem(run)).toBe('inspection_missing');
    expect(startProblem({ ...run, isChecked: true })).toBeNull();
    expect(startProblem({ ...run, isChecked: true, isUnsafe: true })).toBe('vehicle_unsafe');
    expect(startProblem({ ...run, needsCheck: false, isUnsafe: true })).toBeNull();
  });
});
