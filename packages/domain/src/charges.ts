import { addMinutes } from './time.js';
import type { TripStatus } from './trips.js';

export const CHARGE_LINE_TYPES = [
  'BASE',
  'LOADED_MILES',
  'DEADHEAD_MILES',
  'MINIMUM',
  'WAIT',
  'ESCORT',
  'NO_SHOW',
  'LATE_CANCEL',
] as const;
export type ChargeLineType = (typeof CHARGE_LINE_TYPES)[number];

/** Trips that can cost something. Cancelling in time is free. */
export const CHARGED_STATUSES = ['COMPLETED', 'NO_SHOW', 'LATE_CANCEL'] as const;

export const isCharged = (status: TripStatus): boolean =>
  CHARGED_STATUSES.some((charged) => charged === status);

/** How the miles of a trip are rounded before they are paid. */
export const MILE_ROUNDINGS = ['EXACT', 'TENTH_UP', 'WHOLE_UP'] as const;
export type MileRounding = (typeof MILE_ROUNDINGS)[number];

/** Prices of a rate schedule. Amounts are texts, because JavaScript numbers round them. */
export interface Rates {
  readonly baseFare: string;
  readonly perLoadedMile: string;
  readonly perDeadheadMile: string;
  readonly mileRounding: MileRounding;
  readonly minimumFare: string;
  readonly freeWaitMinutes: number;
  readonly perWaitMinute: string;
  /** Paid waiting is rounded up to whole blocks, for example of 30 minutes. */
  readonly waitBlockMinutes: number;
  readonly noShowFee: string;
  readonly lateCancelFee: string;
  readonly escortFee: string;
  readonly baseCode: string | null;
  readonly mileageCode: string | null;
  readonly waitCode: string | null;
  readonly deadheadCode: string | null;
  readonly escortCode: string | null;
  /** Also for a late cancel. */
  readonly noShowCode: string | null;
}

export interface ChargeLine {
  readonly type: ChargeLineType;
  readonly code: string | null;
  readonly units: string;
  readonly rate: string;
  readonly amount: string;
}

export interface ChargeFacts {
  readonly status: TripStatus;
  readonly escorts: number;
  readonly loadedMiles: string;
  readonly deadheadMiles: string;
  /** All minutes of waiting. The free ones are taken off here. */
  readonly waitMinutes: number;
  /** Why this no-show cannot be billed. */
  readonly noShowProblem: NoShowProblem | null;
}

/** `12.5` as 1250. Whole numbers are exact, and BigInt has no upper limit. */
export function toHundredths(value: string): bigint {
  const [whole = '0', part = ''] = value.split('.');
  return BigInt(whole) * 100n + BigInt(part.padEnd(2, '0').slice(0, 2));
}

export const fromHundredths = (value: bigint): string =>
  `${value / 100n}.${String(value % 100n).padStart(2, '0')}`;

/** Hundredths of a mile in one step. */
const ROUNDING_STEPS: Readonly<Record<MileRounding, bigint>> = {
  EXACT: 1n,
  TENTH_UP: 10n,
  WHOLE_UP: 100n,
};

function roundMiles(miles: string, rounding: MileRounding): string {
  const step = ROUNDING_STEPS[rounding];
  return fromHundredths(((toHundredths(miles) + step - 1n) / step) * step);
}

/** The price of a trip, line by line. Every line is rounded to a cent, like on an invoice. */
export function calculateCharge(
  facts: ChargeFacts,
  rates: Rates,
): { lines: ChargeLine[]; total: string } {
  const lines: ChargeLine[] = [];
  let total = 0n;
  const add = (type: ChargeLineType, units: string, rate: string, code: string | null = null) => {
    // Hundredths of a unit times cents. Half a cent is rounded up.
    const amount = (toHundredths(units) * toHundredths(rate) + 50n) / 100n;
    total += amount;
    lines.push({
      type,
      code,
      units: fromHundredths(toHundredths(units)),
      rate: fromHundredths(toHundredths(rate)),
      amount: fromHundredths(amount),
    });
  };
  const addIfAny = (...line: Parameters<typeof add>) => {
    if (toHundredths(line[1]) > 0n && toHundredths(line[2]) > 0n) {
      add(...line);
    }
  };

  if (facts.status === 'COMPLETED') {
    add('BASE', '1', rates.baseFare, rates.baseCode);
    const miles = (driven: string) => roundMiles(driven, rates.mileRounding);
    addIfAny('LOADED_MILES', miles(facts.loadedMiles), rates.perLoadedMile, rates.mileageCode);
    addIfAny(
      'DEADHEAD_MILES',
      miles(facts.deadheadMiles),
      rates.perDeadheadMile,
      rates.deadheadCode,
    );
    // The lowest fare is about the ride itself. Waiting and escorts come on top.
    const missing = toHundredths(rates.minimumFare) - total;
    if (missing > 0n) {
      add('MINIMUM', '1', fromHundredths(missing));
    }
    const paidWait = Math.max(0, facts.waitMinutes - rates.freeWaitMinutes);
    const block = rates.waitBlockMinutes;
    const countedWait = Math.ceil(paidWait / block) * block;
    addIfAny('WAIT', String(countedWait), rates.perWaitMinute, rates.waitCode);
    addIfAny('ESCORT', String(facts.escorts), rates.escortFee, rates.escortCode);
  } else if (facts.status === 'NO_SHOW' && facts.noShowProblem === null) {
    add('NO_SHOW', '1', rates.noShowFee, rates.noShowCode);
  } else if (facts.status === 'LATE_CANCEL') {
    add('LATE_CANCEL', '1', rates.lateCancelFee, rates.noShowCode);
  }
  return { lines, total: fromHundredths(total) };
}

/** Minutes the driver waited. Coming before the planned pickup is not waiting. */
export function waitedMinutes(
  arrivedAt: Date | null,
  pickupAt: Date | null,
  leftAt: Date | null,
): number | null {
  if (arrivedAt === null || leftAt === null) {
    return null;
  }
  const start = pickupAt !== null && pickupAt > arrivedAt ? pickupAt : arrivedAt;
  return Math.max(0, Math.floor((leftAt.getTime() - start.getTime()) / 60_000));
}

/** `EXPIRED`: the trip was corrected afterwards, so the question has to be asked again. */
export const APPROVAL_STATUSES = ['ASKED', 'APPROVED', 'REFUSED', 'EXPIRED'] as const;
export type ApprovalStatus = (typeof APPROVAL_STATUSES)[number];

export const NO_SHOW_PROBLEMS = [
  'payer_does_not_pay',
  'reason_not_billable',
  'no_arrival',
  'needs_approval',
  'arrived_late',
  'waited_too_short',
  'proof_needed',
] as const;
export type NoShowProblem = (typeof NO_SHOW_PROBLEMS)[number];

export interface NoShowRules {
  readonly paysNoShow: boolean;
  readonly reasonBillable: boolean;
  readonly minWaitMinutes: number;
  readonly waitFrom: string;
  readonly lateGraceMinutes: number;
  readonly evidence: string;
  readonly withoutArrival: string;
  /** A second person allowed billing this no-show without a saved arrival. */
  readonly isApproved: boolean;
}

/** Checks the rules of the payer. `null` means that the no-show can be billed. */
export function noShowProblem(
  rules: NoShowRules,
  times: {
    readonly arrivedAt: Date | null;
    readonly leftAt: Date | null;
    readonly pickupAt: Date | null;
    readonly pickupUntil: Date | null;
  },
  /** Saved by the driver app at the arrival and before leaving. */
  proof: { readonly hasLocation: boolean; readonly hasCall: boolean },
): NoShowProblem | null {
  const { arrivedAt, leftAt, pickupAt, pickupUntil } = times;
  if (!rules.paysNoShow) return 'payer_does_not_pay';
  if (!rules.reasonBillable) return 'reason_not_billable';
  if (arrivedAt === null) {
    if (rules.withoutArrival === 'ALWAYS') return null;
    if (rules.withoutArrival !== 'WITH_APPROVAL') return 'no_arrival';
    return rules.isApproved ? null : 'needs_approval';
  }
  if (pickupUntil !== null && arrivedAt > addMinutes(pickupUntil, rules.lateGraceMinutes)) {
    return 'arrived_late';
  }
  const from = rules.waitFrom === 'WINDOW_OPEN' ? pickupAt : null;
  if ((waitedMinutes(arrivedAt, from, leftAt) ?? 0) < rules.minWaitMinutes) {
    return 'waited_too_short';
  }
  const { evidence } = rules;
  const needsLocation = evidence === 'LOCATION' || evidence === 'BOTH';
  const needsCall = evidence === 'CONTACT_ATTEMPT' || evidence === 'BOTH';
  return (needsLocation && !proof.hasLocation) || (needsCall && !proof.hasCall)
    ? 'proof_needed'
    : null;
}
