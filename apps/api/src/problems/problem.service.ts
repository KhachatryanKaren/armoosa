import type { Problem, ReportProblemInput, ResolveProblemInput } from '@armoosa/contracts';
import type { Prisma, Transaction } from '@armoosa/database';
import { PROBLEM_SEVERITY, toLocal } from '@armoosa/domain';
import { Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import type { Member } from '../auth/access.js';
import { conflict, invalid, notFound } from '../common/app-error.js';
import { tripsLeft } from '../driver/plan-version.js';

const dayOf = (date: Date) => date.toISOString().slice(0, 10);

export const toProblem = (incident: Prisma.IncidentGetPayload<Record<string, never>>): Problem => ({
  id: incident.id,
  type: incident.type,
  severity: incident.severity,
  description: incident.description,
  tripId: incident.tripId,
  reportedAt: incident.createdAt.toISOString(),
});

/** Problems on a run during the day. They are incidents that know their run. */
@Injectable()
export class ProblemService {
  constructor(private readonly audit: AuditService) {}

  report(member: Member, runId: string, input: ReportProblemInput): Promise<void> {
    const { companyId } = member;
    const { type, tripId, description, releaseTrips } = input;
    return member.run(async (tx) => {
      // Nobody can put another trip on the run until this is finished.
      await tx.$queryRaw`SELECT id FROM "run" WHERE id = ${runId}::uuid FOR UPDATE`;
      const run = await tx.run.findFirst({ where: { id: runId, companyId } });
      if (run === null) {
        throw notFound();
      }
      if (run.status !== 'PLANNED' && run.status !== 'ACTIVE') {
        throw conflict('run_closed', 'The run is finished or cancelled');
      }
      if (
        tripId !== null &&
        (await tx.trip.count({ where: { id: tripId, companyId, runId } })) === 0
      ) {
        throw invalid({ tripId: 'unknown_reference' });
      }

      const { timezone } = await tx.companySettings.findUniqueOrThrow({ where: { companyId } });
      const today = toLocal(new Date(), timezone).day;
      // A driver can call in sick for tomorrow, and that happens today.
      const happenedOn = dayOf(run.serviceDate) < today ? dayOf(run.serviceDate) : today;
      const problem = {
        type,
        severity: PROBLEM_SEVERITY[type],
        description,
        status: 'OPEN',
        runId,
        tripId,
        driverId: run.driverId,
        vehicleId: run.vehicleId,
      };
      const { id } = await tx.incident.create({
        data: { companyId, happenedOn: new Date(happenedOn), ...problem },
      });
      await this.audit.record(tx, member, {
        action: 'CREATE',
        entityType: 'incident',
        entityId: id,
        after: { happenedOn, ...problem },
      });
      if (releaseTrips) {
        await this.releaseTrips(tx, member, run);
      }
    });
  }

  resolve(member: Member, id: string, { actionTaken }: ResolveProblemInput): Promise<void> {
    const { companyId } = member;
    return member.run(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "incident" WHERE id = ${id}::uuid FOR UPDATE`;
      // Other incidents belong to the running costs and need the right for those.
      const incident = await tx.incident.findFirst({
        where: { id, companyId, runId: { not: null } },
      });
      if (incident === null) {
        throw notFound();
      }
      if (incident.status !== 'OPEN') {
        throw conflict('already_resolved', 'The problem is resolved already');
      }
      const after = { status: 'RESOLVED', actionTaken };
      await tx.incident.update({ where: { id, companyId }, data: after });
      await this.audit.record(tx, member, {
        action: 'UPDATE',
        entityType: 'incident',
        entityId: id,
        before: { status: incident.status, actionTaken: incident.actionTaken },
        after,
      });
    });
  }

  /** Trips that have not started wait for another run. The others go on. */
  private async releaseTrips(
    tx: Transaction,
    { companyId, userId, actorName }: Member,
    run: { readonly id: string; readonly name: string },
  ): Promise<void> {
    await tx.$queryRaw`
      SELECT id FROM "trip" WHERE "run_id" = ${run.id}::uuid ORDER BY id FOR UPDATE`;
    const trips = await tx.trip.findMany({
      where: { companyId, runId: run.id, status: 'ASSIGNED' },
    });
    await tx.trip.updateMany({
      where: { companyId, id: { in: trips.map(({ id }) => id) } },
      data: { runId: null, status: 'SCHEDULED' },
    });
    await tripsLeft(tx, companyId, run.id);
    await tx.tripEvent.createMany({
      data: trips.map(({ id, status }) => ({
        companyId,
        tripId: id,
        fromStatus: status,
        toStatus: 'SCHEDULED' as const,
        actorId: userId,
        actorName,
        note: `${run.name} → –`,
      })),
    });
  }
}
