/** What can go wrong on a run during the day. */
export const PROBLEM_TYPES = [
  'BREAKDOWN',
  'COLLISION',
  'MEDICAL_EMERGENCY',
  'DRIVER_ABSENT',
  'DELAY',
  'OTHER',
] as const;
export type ProblemType = (typeof PROBLEM_TYPES)[number];

export const SEVERITIES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] as const;
export type Severity = (typeof SEVERITIES)[number];

/** Decided by the type, so nobody has to think about it during an emergency. */
export const PROBLEM_SEVERITY: Readonly<Record<ProblemType, Severity>> = {
  BREAKDOWN: 'HIGH',
  COLLISION: 'CRITICAL',
  MEDICAL_EMERGENCY: 'CRITICAL',
  DRIVER_ABSENT: 'HIGH',
  DELAY: 'MEDIUM',
  OTHER: 'MEDIUM',
};

/** For sorting: the most serious first. */
export const bySeverity = (
  a: { readonly severity: string },
  b: { readonly severity: string },
): number => rankOf(b.severity) - rankOf(a.severity);

const rankOf = (severity: string) => SEVERITIES.findIndex((known) => known === severity);
