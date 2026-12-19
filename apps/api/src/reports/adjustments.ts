import type { Prisma } from '@armoosa/database';
import { CHARGED_STATUSES, runHours, type Figure } from '@armoosa/domain';
import { hundredths, chosenTrips, type ReportContext } from './table.js';

/** Not taken back. */
export const ACTIVE = {
  value: { not: null },
  reversedBy: { is: null },
} as const satisfies Prisma.ReportAdjustmentWhereInput;

const CHARGE_SELECT = {
  total: true,
  loadedMiles: true,
  deadheadMiles: true,
  isOutdated: true,
  currency: true,
} as const satisfies Prisma.TripChargeSelect;
type Charge = Prisma.TripChargeGetPayload<{ select: typeof CHARGE_SELECT }>;

/** The figures of a trip with a checked price. */
export const figuresOf = (charge: Charge | null, currency: string) =>
  charge === null || charge.isOutdated || charge.currency !== currency
    ? null
    : {
        loadedMiles: hundredths(charge.loadedMiles),
        deadheadMiles: hundredths(charge.deadheadMiles),
        revenue: hundredths(charge.total),
      };

export interface Adjustments {
  /** The corrected figure of a trip or a run, in hundredths. */
  readonly valueOf: (figure: Figure, id: string) => number | undefined;
  /** Reports show a second column only for figures that somebody corrected. */
  readonly has: (figure: Figure) => boolean;
  /** How much the corrected total differs from the calculated one. */
  readonly difference: (figure: Figure) => number;
}

interface AdjustedWhere {
  readonly trips: Prisma.TripWhereInput;
  /** Only for the report that shows runs. */
  readonly runs?: Prisma.RunWhereInput;
}

/**
 * Only of the chosen trips and runs, so the totals fit to the rows.
 * A trip that turned out not to count for money any more loses its adjustments too.
 */
export async function readAdjustments(
  context: ReportContext,
  { trips, runs }: AdjustedWhere = { trips: chosenTrips(context) },
): Promise<Adjustments> {
  const { tx, companyId, currency } = context;
  const rows = await tx.reportAdjustment.findMany({
    where: {
      companyId,
      ...ACTIVE,
      OR: [
        {
          trip: {
            is: { AND: [trips, { status: { in: [...CHARGED_STATUSES] } }] },
          },
        },
        ...(runs === undefined ? [] : [{ run: { is: runs } }]),
      ],
    },
    include: {
      trip: { select: { charge: { select: CHARGE_SELECT } } },
      run: { select: { startTime: true, endTime: true } },
    },
  });
  const values = new Map<string, number>();
  const differences = new Map<string, number>();
  for (const { figure, value, trip, run, tripId, runId } of rows) {
    const adjusted = hundredths(value ?? 0);
    const figures: Partial<Record<string, number>> | null =
      run === null
        ? figuresOf(trip?.charge ?? null, currency)
        : { plannedHours: hundredths(runHours(run.startTime, run.endTime)) };
    values.set(`${figure} ${tripId ?? runId}`, adjusted);
    differences.set(figure, (differences.get(figure) ?? 0) + adjusted - (figures?.[figure] ?? 0));
  }
  return {
    valueOf: (figure, id) => values.get(`${figure} ${id}`),
    has: (figure) => differences.has(figure),
    difference: (figure) => differences.get(figure) ?? 0,
  };
}
