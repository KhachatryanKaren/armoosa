export const INSPECTION_PHASES = ['BEFORE', 'AFTER'] as const;
export type InspectionPhase = (typeof INSPECTION_PHASES)[number];

/** What a driver checks on the vehicle. */
export const INSPECTION_ITEMS = [
  'BRAKES',
  'STEERING',
  'TIRES',
  'LIGHTS',
  'WINDOWS_MIRRORS',
  'HORN',
  'SEAT_BELTS',
  'DOORS_EXITS',
  'LEAKS',
  'FIRE_EXTINGUISHER',
  'FIRST_AID',
  'CLEANLINESS',
  'LIFT',
  'WHEELCHAIR_STRAPS',
] as const;
export type InspectionItem = (typeof INSPECTION_ITEMS)[number];

const NEED_LIFT: readonly InspectionItem[] = ['LIFT', 'WHEELCHAIR_STRAPS'];

export const inspectionItems = (hasLift: boolean): readonly InspectionItem[] =>
  hasLift ? INSPECTION_ITEMS : INSPECTION_ITEMS.filter((item) => !NEED_LIFT.includes(item));
