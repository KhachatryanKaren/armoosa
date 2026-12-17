import type { AssignedMany, AssignManyInput, RunSuggestions } from '@armoosa/contracts';
import { together } from '@armoosa/database';
import {
  assignmentBlockers,
  isCancelled,
  suggestRuns,
  type AssignmentBlocker,
  type Ride,
} from '@armoosa/domain';
import { Injectable } from '@nestjs/common';
import type { Member } from '../auth/access.js';
import { authorizationCheck } from './authorization-check.js';
import {
  RUN_INCLUDE,
  toPlannedTrip,
  toRunFacts,
  TRIP_INCLUDE,
  type CompanyRules,
  type TripRow,
} from './trip-data.js';

/** More than one dispatcher can handle in a day. Protects the server from a wrong date range. */
const DAY_LIMIT = 1000;

function toRide(row: TripRow, rules: CompanyRules): Ride | null {
  const planned = toPlannedTrip(row, rules);
  return (
    planned && {
      ...planned,
      id: row.id,
      memberId: row.memberId,
      from: row.pickupAddress,
      to: row.dropoffAddress,
    }
  );
}

/** Puts many trips on runs together. One trip is moved by the trip service. */
@Injectable()
export class AssignmentService {
  /** Suggestions for the trips of a day that wait for a run. Nothing is saved. */
  suggest(member: Member, date: string): Promise<RunSuggestions> {
    const { companyId } = member;
    const serviceDate = new Date(date);
    return member.run(async (tx) => {
      const [rules, runs, trips] = await together(
        () => tx.companySettings.findUniqueOrThrow({ where: { companyId } }),
        () =>
          tx.run.findMany({
            where: { companyId, serviceDate, status: { in: ['PLANNED', 'ACTIVE'] } },
            include: RUN_INCLUDE,
            orderBy: [{ startTime: 'asc' }, { name: 'asc' }],
            take: DAY_LIMIT,
          }),
        () =>
          tx.trip.findMany({
            where: { companyId, serviceDate },
            include: TRIP_INCLUDE,
            orderBy: [{ pickupAt: 'asc' }, { number: 'asc' }],
            take: DAY_LIMIT,
          }),
      );
      const waiting = trips.filter(({ status }) => status === 'SCHEDULED');
      const problemOf = await authorizationCheck(tx, companyId, waiting, { lock: false });
      const problems = new Map(waiting.map((row) => [row.id, problemOf(row)]));
      const ridesOf = (rows: readonly TripRow[]) =>
        rows.map((row) => toRide(row, rules)).filter((ride) => ride !== null);

      const now = new Date();
      const suggestions = suggestRuns(
        ridesOf(waiting).filter(
          // A pickup that is already over needs a person and not a plan.
          ({ id, pickupAt }) => pickupAt > now && problems.get(id) === null,
        ),
        runs.map((run) => ({
          id: run.id,
          facts: toRunFacts(run, rules.timezone),
          rides: ridesOf(
            trips.filter(({ runId, status }) => runId === run.id && !isCancelled(status)),
          ),
        })),
      );
      return {
        items: waiting.map(({ id }) => ({
          tripId: id,
          runId: suggestions.get(id)?.runId ?? null,
          reason: suggestions.get(id)?.reason ?? null,
          problem: problems.get(id) ?? null,
        })),
      };
    });
  }

  /** Saves all trips that are allowed, and says why the others are not. */
  assign(member: Member, items: AssignManyInput['items']): Promise<AssignedMany> {
    const { companyId } = member;
    const ids = items.map(({ tripId }) => tripId);
    return member.run(async (tx) => {
      // Always in the same order, so two dispatchers never wait for each other.
      await tx.$queryRaw`SELECT id FROM "trip" WHERE id = ANY(${ids}::uuid[]) ORDER BY id FOR UPDATE`;
      const [rules, runs, trips] = await together(
        () => tx.companySettings.findUniqueOrThrow({ where: { companyId } }),
        () =>
          tx.run.findMany({
            where: { companyId, id: { in: items.map(({ runId }) => runId) } },
            include: RUN_INCLUDE,
          }),
        () =>
          tx.trip.findMany({
            // A trip that got a run meanwhile stays there.
            where: { companyId, id: { in: ids }, status: 'SCHEDULED' },
            include: TRIP_INCLUDE,
          }),
      );
      const problemOf = await authorizationCheck(tx, companyId, trips, { lock: true });

      const check = ({ tripId, runId }: (typeof items)[number]) => {
        const row = trips.find(({ id }) => id === tripId);
        const run = runs.find(({ id }) => id === runId);
        if (row === undefined) return { problem: 'changed_meanwhile' };
        if (run === undefined) return { problem: 'not_found' };
        const facts = toRunFacts(run, rules.timezone);
        const planned = toPlannedTrip(row, rules);
        const blocker: AssignmentBlocker | undefined =
          planned === null ? undefined : assignmentBlockers(planned, facts)[0];
        const problem = blocker ?? problemOf(row);
        return problem === null ? { row, run } : { problem };
      };
      const checked = items.map((item) => ({ tripId: item.tripId, ...check(item) }));
      const good = checked.flatMap(({ row, run }) => (row && run ? [{ row, run }] : []));

      for (const run of runs) {
        const own = good.filter((one) => one.run === run).map(({ row }) => row.id);
        if (own.length > 0) {
          await tx.trip.updateMany({
            where: { companyId, id: { in: own } },
            data: { runId: run.id, status: 'ASSIGNED' },
          });
        }
      }
      await tx.tripEvent.createMany({
        data: good.map(({ row, run }) => ({
          companyId,
          tripId: row.id,
          fromStatus: row.status,
          toStatus: 'ASSIGNED',
          actorId: member.userId,
          actorName: member.actorName,
          note: `– → ${run.name}`,
        })),
      });
      return {
        assigned: good.length,
        refused: checked.flatMap(({ tripId, problem }) =>
          problem === undefined ? [] : [{ tripId, problem }],
        ),
      };
    });
  }
}
