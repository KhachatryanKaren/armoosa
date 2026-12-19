import type { Adjustable, NewAdjustmentInput } from '@armoosa/contracts';
import type { Prisma, Transaction } from '@armoosa/database';
import {
  can,
  FIGURES,
  isCharged,
  REPORTS,
  runHours,
  type AdjustableReport,
  type Figure,
} from '@armoosa/domain';
import { Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import type { Member } from '../auth/access.js';
import { conflict, forbidden, invalid, notFound } from '../common/app-error.js';
import { ACTIVE, figuresOf } from './adjustments.js';
import { hundredths, toText } from './table.js';

type Figures = Partial<Record<Figure, number | null>>;

@Injectable()
export class AdjustmentService {
  constructor(private readonly audit: AuditService) {}

  open(member: Member, report: AdjustableReport, targetId: string): Promise<Adjustable> {
    this.check(member, report);
    return member.run(async (tx) => {
      const figures = await this.figures(tx, member, report, targetId);
      const active = await tx.reportAdjustment.findMany({
        where: { companyId: member.companyId, ...this.target(report, targetId), ...ACTIVE },
      });
      return FIGURES.flatMap((figure) => {
        const calculated = figures[figure];
        if (calculated === undefined) {
          return [];
        }
        const adjustment = active.find((candidate) => candidate.figure === figure);
        return [
          {
            figure,
            calculated: calculated === null ? null : toText(calculated),
            adjustment:
              adjustment === undefined
                ? null
                : {
                    id: adjustment.id,
                    value: adjustment.value?.toFixed(2) ?? '0.00',
                    reason: adjustment.reason,
                    savedBy: adjustment.actorName,
                    savedAt: adjustment.createdAt.toISOString(),
                  },
          },
        ];
      });
    });
  }

  add(member: Member, { report, targetId, figure, value, reason }: NewAdjustmentInput) {
    this.check(member, report);
    const { companyId } = member;
    return member.run(async (tx) => {
      await this.lock(tx, report, targetId);
      const calculated = (await this.figures(tx, member, report, targetId))[figure];
      if (calculated === undefined) {
        throw forbidden();
      }
      if (calculated === hundredths(value)) {
        throw invalid({ value: 'same_value' });
      }
      const target = this.target(report, targetId);
      const exists = await tx.reportAdjustment.count({
        where: { companyId, ...target, figure, ...ACTIVE },
      });
      if (exists > 0) {
        throw conflict('adjustment_exists', 'Take back the other adjustment first');
      }
      const before = calculated === null ? null : toText(calculated);
      const { id } = await tx.reportAdjustment.create({
        data: {
          companyId,
          ...target,
          figure,
          calculated: before,
          value,
          reason,
          actorId: member.userId,
          actorName: member.actorName,
        },
      });
      await this.audit.record(tx, member, {
        action: 'CREATE',
        entityType: 'report_adjustment',
        entityId: id,
        before: { ...target, [figure]: before },
        after: { ...target, [figure]: value },
        reason,
      });
    });
  }

  /** The old row stays. A new one points to it, so nothing disappears. */
  reverse(member: Member, id: string, reason: string): Promise<void> {
    const { companyId } = member;
    return member.run(async (tx) => {
      const row = await tx.reportAdjustment.findFirst({
        where: { id, companyId, value: { not: null } },
      });
      if (row === null) {
        throw notFound();
      }
      const report = row.tripId === null ? 'runs' : 'trips';
      this.check(member, report);
      if (row.figure === 'revenue' && !can(member, 'invoices:view')) {
        throw forbidden();
      }
      await this.lock(tx, report, row.tripId ?? row.runId ?? '');
      if ((await tx.reportAdjustment.count({ where: { companyId, reversesId: id } })) > 0) {
        throw conflict('adjustment_reversed', 'It was taken back already');
      }
      const target = { tripId: row.tripId, runId: row.runId };
      await tx.reportAdjustment.create({
        data: {
          companyId,
          ...target,
          figure: row.figure,
          reason,
          reversesId: id,
          actorId: member.userId,
          actorName: member.actorName,
        },
      });
      await this.audit.record(tx, member, {
        action: 'UPDATE',
        entityType: 'report_adjustment',
        entityId: id,
        before: { ...target, [row.figure]: row.value?.toFixed(2) ?? null },
        after: { ...target, [row.figure]: null },
        reason,
      });
    });
  }

  private check(member: Member, report: AdjustableReport): void {
    if (!can(member, 'reports:view') || !can(member, REPORTS[report].permission)) {
      throw forbidden();
    }
  }

  private target(report: AdjustableReport, id: string) {
    const isTrip = report === 'trips';
    return { tripId: isTrip ? id : null, runId: isTrip ? null : id };
  }

  /** Two people cannot adjust the same trip or run at once. */
  private lock(
    tx: Transaction,
    report: AdjustableReport,
    id: string,
  ): Prisma.PrismaPromise<unknown> {
    return report === 'trips'
      ? tx.$queryRaw`SELECT id FROM "trip" WHERE id = ${id}::uuid FOR UPDATE`
      : tx.$queryRaw`SELECT id FROM "run" WHERE id = ${id}::uuid FOR UPDATE`;
  }

  /** The calculated figures that this person may see, in hundredths. */
  private async figures(
    tx: Transaction,
    member: Member,
    report: AdjustableReport,
    id: string,
  ): Promise<Figures> {
    const { companyId } = member;
    if (report === 'runs') {
      const run = await tx.run.findFirst({ where: { id, companyId } });
      if (run === null) {
        throw notFound();
      }
      return { plannedHours: hundredths(runHours(run.startTime, run.endTime)) };
    }
    const trip = await tx.trip.findFirst({ where: { id, companyId }, include: { charge: true } });
    if (trip === null) {
      throw notFound();
    }
    if (!isCharged(trip.status)) {
      throw conflict('nothing_to_adjust', 'Only a finished trip has figures');
    }
    const { currency } = await tx.companySettings.findUniqueOrThrow({ where: { companyId } });
    const figures = figuresOf(trip.charge, currency);
    return {
      loadedMiles: figures?.loadedMiles ?? null,
      deadheadMiles: figures?.deadheadMiles ?? null,
      ...(can(member, 'invoices:view') && { revenue: figures?.revenue ?? null }),
    };
  }
}
