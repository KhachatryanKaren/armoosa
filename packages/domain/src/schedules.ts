export const WEEKDAYS = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'] as const;
export type Weekday = (typeof WEEKDAYS)[number];

const DAY_MS = 86_400_000;

/** Days are `YYYY-MM-DD`. */
export interface RepeatingPlan {
  readonly weekdays: readonly string[];
  readonly validFrom: string;
  /** `null`: without an end. */
  readonly validTo: string | null;
}

export function weekdayOf(day: string): Weekday {
  // The week of JavaScript starts on Sunday.
  return WEEKDAYS[(new Date(day).getUTCDay() + 6) % 7] as Weekday;
}

/** Days of the plan between two days. Both ends are included. */
export function scheduledDays(plan: RepeatingPlan, from: string, until: string): string[] {
  const first = plan.validFrom > from ? plan.validFrom : from;
  const last = plan.validTo !== null && plan.validTo < until ? plan.validTo : until;
  const days: string[] = [];
  for (let time = Date.parse(first); time <= Date.parse(last); time += DAY_MS) {
    const day = new Date(time).toISOString().slice(0, 10);
    if (plan.weekdays.includes(weekdayOf(day))) {
      days.push(day);
    }
  }
  return days;
}
