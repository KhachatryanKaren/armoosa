import { REPORT_STATUSES, type Report, type ReportQuery } from '@armoosa/contracts';
import { can, REPORT_FILTERS, REPORTS, type ReportName } from '@armoosa/domain';
import { Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import type { Member } from '../auth/access.js';
import { conflict, forbidden, invalid } from '../common/app-error.js';
import { adjustmentsReport } from './adjustments-report.js';
import { membersReport, vehiclesReport } from './directories.js';
import { driversReport, revenueReport, runsReport } from './grouped-reports.js';
import { lateTripsReport, onTimeReport } from './on-time-report.js';
import { speedReport } from './speed-report.js';
import { MOST_ROWS, type ReportBuilder } from './table.js';
import { notPerformedReport, tripsReport } from './trip-reports.js';
import { unpaidReport } from './unpaid-report.js';

const BUILDERS: Readonly<Record<ReportName, ReportBuilder>> = {
  trips: tripsReport,
  notPerformed: notPerformedReport,
  onTime: onTimeReport,
  lateTrips: lateTripsReport,
  runs: runsReport,
  drivers: driversReport,
  speed: speedReport,
  revenue: revenueReport,
  unpaid: unpaidReport,
  vehicles: vehiclesReport,
  members: membersReport,
  adjustments: adjustmentsReport,
};

const MOST_NAMES = 200;

@Injectable()
export class ReportService {
  constructor(private readonly audit: AuditService) {}

  /** A run repeats on many days with the same name, so the filter asks for the name. */
  runNames(member: Member, { from, to }: ReportQuery): Promise<string[]> {
    if (!can(member, 'runs:view')) {
      throw forbidden();
    }
    const { companyId } = member;
    return member.run(async (tx) => {
      const runs = await tx.run.groupBy({
        by: ['name'],
        where: { companyId, serviceDate: { gte: new Date(from), lte: new Date(to) } },
        orderBy: { name: 'asc' },
        take: MOST_NAMES,
      });
      return runs.map(({ name }) => name);
    });
  }

  read(member: Member, name: ReportName, query: ReportQuery): Promise<Report> {
    const { companyId } = member;
    const { permission, hasPeriod, filters } = REPORTS[name];
    if (!can(member, permission)) {
      throw forbidden();
    }
    // A filter that does nothing would look like one that found everything.
    const unused = REPORT_FILTERS.filter(
      (filter) => query[filter] !== undefined && !filters.some((known) => known === filter),
    );
    const { status } = query;
    if (status !== undefined && REPORT_STATUSES[name]?.includes(status) !== true) {
      unused.push('status');
    }
    if (unused.length > 0) {
      throw invalid(Object.fromEntries(unused.map((filter) => [filter, 'invalid_value'])));
    }
    return member.run(async (tx) => {
      const { currency, timezone } = await tx.companySettings.findUniqueOrThrow({
        where: { companyId },
      });
      const report = await BUILDERS[name]({
        tx,
        companyId,
        currency,
        timezone,
        showsMoney: can(member, 'invoices:view'),
        showsRuns: can(member, 'runs:view'),
        query,
      });
      if (query.all && report.count > MOST_ROWS) {
        throw conflict('report_too_long', `A file has at most ${MOST_ROWS} rows`);
      }
      await this.audit.record(tx, member, {
        action: 'READ',
        entityType: 'report',
        entityId: companyId,
        after: {
          report: name,
          ...(hasPeriod && { from: query.from, to: query.to }),
          count: report.rows.length,
          exported: query.all,
        },
      });
      return report;
    });
  }
}
