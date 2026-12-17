import type { Report, ReportQuery } from '@armoosa/contracts';
import { can, REPORTS, type ReportName } from '@armoosa/domain';
import { Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import type { Member } from '../auth/access.js';
import { conflict, forbidden } from '../common/app-error.js';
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

@Injectable()
export class ReportService {
  constructor(private readonly audit: AuditService) {}

  read(member: Member, name: ReportName, query: ReportQuery): Promise<Report> {
    const { companyId } = member;
    const { permission, hasPeriod } = REPORTS[name];
    if (!can(member, permission)) {
      throw forbidden();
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
