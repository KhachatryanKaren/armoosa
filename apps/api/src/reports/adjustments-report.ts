import type { Report } from '@armoosa/contracts';
import { isoOf } from '../trips/trip-data.js';
import { dayOf, inPeriod, rowLimit, toReport, type Column, type ReportContext } from './table.js';

/** Every figure corrected by hand, also the ones that were taken back. */
export async function adjustmentsReport(context: ReportContext): Promise<Report> {
  const { tx, companyId, showsMoney, showsRuns } = context;
  const where = {
    companyId,
    value: { not: null },
    ...(!showsMoney && { figure: { not: 'revenue' } }),
    OR: [
      { trip: { is: inPeriod(context) } },
      ...(showsRuns ? [{ run: { is: inPeriod(context) } }] : []),
    ],
  };
  const rows = await tx.reportAdjustment.findMany({
    where,
    include: {
      trip: { select: { number: true, serviceDate: true } },
      run: { select: { name: true, serviceDate: true } },
      reversedBy: true,
    },
    orderBy: { id: 'desc' },
    take: rowLimit(context),
  });
  const columns: Column<(typeof rows)[number]>[] = [
    {
      name: 'adjustedItem',
      type: 'text',
      value: ({ trip, run }) => (trip === null ? (run?.name ?? null) : String(trip.number)),
    },
    {
      name: 'day',
      type: 'day',
      value: ({ trip, run }) => dayOf((trip ?? run)?.serviceDate ?? null),
    },
    { name: 'figure', type: 'figure', value: ({ figure }) => figure },
    {
      name: 'calculated',
      type: 'decimal',
      value: ({ calculated }) => calculated?.toFixed(2) ?? null,
    },
    { name: 'adjusted', type: 'decimal', value: ({ value }) => value?.toFixed(2) ?? null },
    { name: 'reason', type: 'text', value: ({ reason }) => reason },
    { name: 'adjustedBy', type: 'text', value: ({ actorName }) => actorName },
    { name: 'adjustedAt', type: 'moment', value: ({ createdAt }) => isoOf(createdAt) },
    { name: 'reversedBy', type: 'text', value: ({ reversedBy }) => reversedBy?.actorName ?? null },
    {
      name: 'reversedAt',
      type: 'moment',
      value: ({ reversedBy }) => isoOf(reversedBy?.createdAt ?? null),
    },
    {
      name: 'reversalReason',
      type: 'text',
      value: ({ reversedBy }) => reversedBy?.reason ?? null,
    },
  ];
  return toReport(context, columns, rows, { count: await tx.reportAdjustment.count({ where }) });
}
