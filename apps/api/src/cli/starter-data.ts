import type { Prisma } from '@armoosa/database';

/** Usual values that a new company can change or switch off later. */

export const LEVELS_OF_SERVICE: Prisma.LevelOfServiceCreateWithoutCompanyInput[] = [
  { name: 'Ambulatory', code: 'AMB', positionType: 'AMBULATORY', requiresLift: false },
  { name: 'Wheelchair', code: 'WC', positionType: 'WHEELCHAIR', requiresLift: true },
  { name: 'Stretcher', code: 'STR', positionType: 'STRETCHER', requiresLift: false },
].map((level, index) => ({
  ...level,
  capacityUnits: 1,
  requiresAttendant: level.positionType === 'STRETCHER',
  sortOrder: index + 1,
  status: 'ACTIVE',
}));

export const NO_SHOW_REASONS: Prisma.NoShowReasonCreateWithoutCompanyInput[] = [
  { code: 'NOT_FOUND', label: 'Passenger was not at the pickup', billable: true },
  { code: 'NOT_READY', label: 'Passenger was not ready in time', billable: false },
  { code: 'REFUSED', label: 'Passenger refused the ride', billable: false },
  { code: 'CANCELLED_AT_DOOR', label: 'Cancelled when the driver arrived', billable: false },
  { code: 'WRONG_ADDRESS', label: 'The address was wrong', billable: false },
  { code: 'NOT_RELEASED', label: 'The facility did not release the passenger', billable: false },
].map((reason, index) => ({ ...reason, sortOrder: index + 1, status: 'ACTIVE' }));
