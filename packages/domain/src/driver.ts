import type { TripStatus } from './trips.js';

/** Steps that a driver chooses in the app. Cancelling stays with the office. */
const DRIVER_STEPS: Partial<Record<TripStatus, readonly DriverStep[]>> = {
  ASSIGNED: ['EN_ROUTE'],
  EN_ROUTE: ['ARRIVED', 'ASSIGNED'],
  ARRIVED: ['ON_BOARD', 'NO_SHOW'],
  ON_BOARD: ['COMPLETED'],
};

export const DRIVER_STEP_NAMES = [
  'ASSIGNED',
  'EN_ROUTE',
  'ARRIVED',
  'ON_BOARD',
  'COMPLETED',
  'NO_SHOW',
] as const;
export type DriverStep = (typeof DRIVER_STEP_NAMES)[number];

export const driverSteps = (status: TripStatus): readonly DriverStep[] =>
  DRIVER_STEPS[status] ?? [];

/** The driver still has to do something on these trips, so the shift cannot end. */
export const OPEN_DRIVER_STATUSES = ['ASSIGNED', 'EN_ROUTE', 'ARRIVED', 'ON_BOARD'] as const;

export const isOpenForDriver = (status: TripStatus): boolean =>
  OPEN_DRIVER_STATUSES.some((open) => open === status);

export const SIGNERS = ['PASSENGER', 'ESCORT', 'FACILITY'] as const;
export type Signer = (typeof SIGNERS)[number];

/** A phone can be without internet for a long weekend shift, but not for longer. */
export const MOST_SECONDS_AGO = 3 * 24 * 60 * 60;

/** Size of the field for a signature. The lines of a drawing use these units. */
export const SIGNATURE_SIZE = { width: 1000, height: 400 } as const;
