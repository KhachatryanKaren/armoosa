import { describe, expect, it } from 'vitest';
import { usedFilters } from './report-filters';

describe('filters of a report', () => {
  const values = { run: 'North', driverId: 'd', payerId: '', status: 'COMPLETED' };

  it('uses only the chosen filters that the report has', () => {
    expect(usedFilters('trips', values)).toEqual({
      run: 'North',
      driverId: 'd',
      status: 'COMPLETED',
    });
    expect(usedFilters('revenue', values)).toEqual({ run: 'North', driverId: 'd' });
    expect(usedFilters('adjustments', values)).toEqual({});
  });

  it('forgets a status that the rows of the report cannot have', () => {
    expect(usedFilters('runs', values)).toEqual({ run: 'North', driverId: 'd' });
    expect(usedFilters('members', { status: 'ACTIVE' })).toEqual({ status: 'ACTIVE' });
  });
});
