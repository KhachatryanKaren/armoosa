import type {
  Report,
  ReportCell,
  ReportCellType,
  ReportColumnName,
  ReportQuery,
} from '@armoosa/contracts';
import type { Prisma, Transaction } from '@armoosa/database';
import { CHARGED_STATUSES } from '@armoosa/domain';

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
  }: { count?: number; withoutPrice?: number | null; keyOf?: (row: Row) => string } = {},
): Report {
  const shown = columns.filter(({ isMoney }) => isMoney !== true || showsMoney);
  const page = query.all ? rows : rows.slice(0, PAGE_ROWS);
  return {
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
