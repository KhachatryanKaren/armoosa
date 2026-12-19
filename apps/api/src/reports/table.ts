import type {
  Report,
  ReportCell,
  ReportCellType,
  ReportColumnName,
  ReportQuery,
} from '@armoosa/contracts';
import type { Prisma, Transaction } from '@armoosa/database';
import { CHARGED_STATUSES, type TripStatus } from '@armoosa/domain';

const PAGE_ROWS = 100;
export const MOST_ROWS = 20_000;

export interface ReportContext {
  readonly tx: Transaction;
  readonly companyId: string;
  readonly currency: string;
  readonly timezone: string;
  /** Prices are only for people who may see invoices. */
  readonly showsMoney: boolean;
  readonly showsRuns: boolean;
  readonly query: ReportQuery;
}
export type ReportBuilder = (context: ReportContext) => Promise<Report>;

export interface Column<Row> {
  readonly name: ReportColumnName;
  readonly type: ReportCellType;
  readonly value: (row: Row) => ReportCell;
  readonly total?: ReportCell;
  readonly isMoney?: true;
}

type Card = Report['cards'][number];
/** The name of a column whose total is shown big, or a figure of its own. */
export type CardSource = ReportColumnName | Card;

/** One row more than allowed is enough to know that there are too many. */
export const rowLimit = ({ query }: ReportContext) => (query.all ? MOST_ROWS + 1 : PAGE_ROWS);

export function toReport<Row>(
  { showsMoney, query }: ReportContext,
  columns: readonly Column<Row>[],
  rows: readonly Row[],
  {
    count = rows.length,
    withoutPrice = null,
    keyOf,
    cards = [],
  }: {
    count?: number;
    withoutPrice?: number | null;
    keyOf?: (row: Row) => string;
    cards?: readonly CardSource[];
  } = {},
): Report {
  const shown = columns.filter(({ isMoney }) => isMoney !== true || showsMoney);
  const page = query.all ? rows : rows.slice(0, PAGE_ROWS);
  const cardOf = (source: CardSource): Card[] => {
    if (typeof source !== 'string') {
      return [source];
    }
    const column =
      shown.find(({ name }) => name === `${source}Adjusted`) ??
      shown.find(({ name }) => name === source);
    return column === undefined
      ? []
      : [
          {
            // Added up, the prices of the trips are the revenue.
            name: source === 'price' ? 'revenue' : source,
            type: column.type,
            value: column.total ?? null,
          },
        ];
  };
  return {
    cards: cards.flatMap(cardOf),
    columns: shown.map(({ name, type }) => ({ name, type })),
    rows: page.map((row) => shown.map(({ value }) => value(row))),
    keys: keyOf === undefined ? null : page.map(keyOf),
    totals: shown.some(({ total }) => total !== undefined)
      ? shown.map(({ total }) => total ?? null)
      : null,
    count,
    withoutPrice: showsMoney ? withoutPrice : null,
  };
}

export const dayOf = (date: Date | null) => date?.toISOString().slice(0, 10) ?? null;

export const inPeriod = ({ companyId, query }: ReportContext) => ({
  companyId,
  serviceDate: { gte: new Date(query.from), lte: new Date(query.to) },
});

/** The trips of the period that fit to the filters. `status` is checked before. */
export function chosenTrips(context: ReportContext): Prisma.TripWhereInput {
  const { run, driverId, vehicleId, payerId, levelOfServiceId, status } = context.query;
  return {
    ...inPeriod(context),
    ...(run !== undefined && { run: { is: { name: run } } }),
    ...(driverId !== undefined && { driverId }),
    ...(vehicleId !== undefined && { vehicleId }),
    ...(payerId !== undefined && { payerId }),
    ...(levelOfServiceId !== undefined && { levelOfServiceId }),
    ...(status !== undefined && { status: status as TripStatus }),
  };
}

/** The same for runs. */
export function chosenRuns(context: ReportContext) {
  const { run, driverId, vehicleId, status } = context.query;
  return {
    ...inPeriod(context),
    ...(run !== undefined && { name: run }),
    ...(driverId !== undefined && { driverId }),
    ...(vehicleId !== undefined && { vehicleId }),
    ...(status !== undefined && { status: status }),
  } satisfies Prisma.RunWhereInput;
}

/** A price counts after it was checked, like on an invoice. */
export const countedCharge = ({ companyId, currency }: ReportContext) =>
  ({ companyId, currency, isOutdated: false }) as const satisfies Prisma.TripChargeWhereInput;

export const withoutPrice = (
  context: ReportContext,
  where: Prisma.TripWhereInput,
): Promise<number> =>
  context.tx.trip.count({
    where: {
      AND: [where, { status: { in: [...CHARGED_STATUSES] } }],
      NOT: { charge: { is: countedCharge(context) } },
    },
  });

/** Miles and money are counted in hundredths, because whole numbers add exactly. */
export const hundredths = (value: { toString(): string }) => Math.round(Number(value) * 100);
export const toText = (value: number) => (value / 100).toFixed(2);
