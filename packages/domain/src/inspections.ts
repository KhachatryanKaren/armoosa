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

/** Without the items that a vehicle without a lift does not have. */
export const inspectionItems = (
  hasLift: boolean,
  items: readonly InspectionItem[] = INSPECTION_ITEMS,
): readonly InspectionItem[] =>
  hasLift ? items : items.filter((item) => !NEED_LIFT.includes(item));

export interface InspectionForm {
  readonly phase: InspectionPhase;
  readonly isActive: boolean;
  /** A driver cannot start the shift without the check. Only for the check before it. */
  readonly isRequired: boolean;
  readonly items: readonly InspectionItem[];
  /** Own questions of the company. */
  readonly questions: readonly string[];
}

/** What drivers check until the company changes it. */
export const usualForm = (phase: InspectionPhase): InspectionForm => ({
  phase,
  isActive: true,
  isRequired: false,
  items: INSPECTION_ITEMS,
  questions: [],
});

export interface StartCheck {
  /** The company wants the check, and nobody let the driver start without it. */
  readonly needsCheck: boolean;
  readonly isChecked: boolean;
  /** The driver said that the vehicle is not safe, and it is not repaired. */
  readonly isUnsafe: boolean;
}

/** Why the shift cannot start yet. The app asks the same as the server. */
export function startProblem({ needsCheck, isChecked, isUnsafe }: StartCheck) {
  if (!needsCheck) {
    return null;
  }
  return isChecked ? (isUnsafe ? 'vehicle_unsafe' : null) : 'inspection_missing';
}
