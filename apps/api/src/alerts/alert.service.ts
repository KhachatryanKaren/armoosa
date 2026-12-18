import type { Alert, HandleAlertInput } from '@armoosa/contracts';
import { together, type Prisma, type Transaction } from '@armoosa/database';
import {
  byUrgency,
  fasterThan,
  isCancelled,
  isDuringShift,
  lastSpeeding,
  needsCall,
  OPEN_DRIVER_STATUSES,
  POSITION_LOST_MINUTES,
  speedIn,
  toLocal,
  tripAlerts,
  type AlertKind,
} from '@armoosa/domain';
import { Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import type { Member } from '../auth/access.js';
import { conflict } from '../common/app-error.js';
import { hasToBeRead, planChangedAt, planVersion } from '../driver/plan-version.js';
import { lastPositions, minutesSince } from '../trips/last-positions.js';
import { personName } from '../trips/trip-data.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const dayOf = (date: Date) => date.toISOString().slice(0, 10);

const RUN_INCLUDE = { driver: { include: { dispatchers: true } } } as const;
const TRIP_INCLUDE = {
  member: true,
  dispatchers: true,
  run: { include: RUN_INCLUDE },
} as const satisfies Prisma.TripInclude;
type TripRow = Prisma.TripGetPayload<{ include: typeof TRIP_INCLUDE }>;
type RunRow = Prisma.RunGetPayload<{ include: typeof RUN_INCLUDE }>;

type Found = Omit<Alert, 'moment' | 'handled'> & { readonly moment: Date };

const keyOf = (alert: { kind: string; subjectId: string; moment: Date }) =>
  `${alert.kind}:${alert.subjectId}:${alert.moment.getTime()}`;

/**
 * Alerts are calculated from the trips, shifts and problems of now, so they end by themselves.
 * Only the answer "I take care of it" is saved.
 */
@Injectable()
export class AlertService {
  constructor(private readonly audit: AuditService) {}

  list({ companyId, run }: Member): Promise<Alert[]> {
    return run(async (tx) => {
      const alerts = await this.find(tx, companyId);
      const handled = await tx.handledAlert.findMany({
        where: { companyId, subjectId: { in: alerts.map(({ subjectId }) => subjectId) } },
      });
      const answers = new Map(handled.map((answer) => [keyOf(answer), answer]));
      return alerts.map((alert) => {
        const answer = answers.get(keyOf(alert));
        return {
          ...alert,
          moment: alert.moment.toISOString(),
          handled: answer ? { by: answer.handledByName, at: answer.createdAt.toISOString() } : null,
        };
      });
    });
  }

  handle(member: Member, input: HandleAlertInput): Promise<void> {
    const { companyId, userId, actorName } = member;
    const asked = { ...input, moment: new Date(input.moment) };
    return member.run(async (tx) => {
      const alerts = await this.find(tx, companyId);
      if (!alerts.some((alert) => keyOf(alert) === keyOf(asked))) {
        throw conflict('alert_over', 'This alert is over');
      }
      // Two people can press it at the same time. The first one counts.
      const { count } = await tx.handledAlert.createMany({
        data: [{ companyId, ...asked, handledById: userId, handledByName: actorName }],
        skipDuplicates: true,
      });
      if (count === 0) {
        throw conflict('alert_handled', 'Another person takes care of it');
      }
      await this.audit.record(tx, member, {
        action: 'CREATE',
        entityType: 'handled_alert',
        entityId: input.subjectId,
        after: { kind: input.kind },
      });
    });
  }

  private async find(tx: Transaction, companyId: string): Promise<Found[]> {
    const now = new Date();
    const found = await together(
      () => this.trips(tx, companyId, now),
      () => this.silentDrivers(tx, companyId, now),
      () => this.fastDrivers(tx, companyId, now),
      () => this.unreadChanges(tx, companyId, now),
      () => this.problems(tx, companyId),
    );
    return found.flat().sort(byUrgency);
  }

  private async trips(tx: Transaction, companyId: string, now: Date): Promise<Found[]> {
    const rules = await tx.companySettings.findUniqueOrThrow({ where: { companyId } });
    const today = Date.parse(toLocal(now, rules.timezone).day);
    const rows = await tx.trip.findMany({
      where: {
        companyId,
        status: { in: ['WILL_CALL', 'SCHEDULED', 'ASSIGNED', 'EN_ROUTE', 'ARRIVED'] },
        // Night trips belong to yesterday, and the first ones of tomorrow are near at midnight.
        serviceDate: { gte: new Date(today - DAY_MS), lte: new Date(today + DAY_MS) },
      },
      include: {
        ...TRIP_INCLUDE,
        outboundTrip: true,
        // The last time when the passenger of a will-call was ready.
        events: {
          where: { fromStatus: 'WILL_CALL', toStatus: { in: ['SCHEDULED', 'ASSIGNED'] } },
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
      },
    });
    return rows.flatMap((row) => {
      const there = row.outboundTrip;
      const [released] = row.events;
      const watched = {
        ...row,
        broughtAt: there?.droppedOffAt ?? null,
        releasedAt: released ? readySince(row, released.createdAt, rules.timezone) : null,
        hasDriver: row.run?.driver != null,
        missedAt:
          there !== null && (there.status === 'NO_SHOW' || isCancelled(there.status))
            ? (there.pickupAt ?? there.serviceDate)
            : null,
      };
      return tripAlerts(watched, rules, now).map((alert) => ({
        ...alert,
        ...aboutTrip(row),
        subjectId: row.id,
        problem: null,
      }));
    });
  }

  /** The app of a driver who still has trips sends nothing any more. */
  private async silentDrivers(tx: Transaction, companyId: string, now: Date): Promise<Found[]> {
    const shifts = await tx.driverShift.findMany({
      where: {
        companyId,
        endedAt: null,
        run: { trips: { some: { status: { in: [...OPEN_DRIVER_STATUSES] } } } },
      },
      include: { run: { include: RUN_INCLUDE } },
    });
    const watched = shifts.filter(
      (shift) => shift.driverId === shift.run.driverId && isDuringShift(now, shift),
    );
    const positions = await lastPositions(
      tx,
      companyId,
      watched.map(({ id }) => id),
    );
    return watched.flatMap(({ id, startedAt, run }) => {
      const moment = positions.get(id)?.recordedAt ?? startedAt;
      return minutesSince(moment, now.getTime()) > POSITION_LOST_MINUTES
        ? [{ kind: 'NO_LOCATION', subjectId: id, moment, ...aboutRun(run), problem: null }]
        : [];
    });
  }

  /** The phone of a driver on a shift has measured more than the company allows. */
  private async fastDrivers(tx: Transaction, companyId: string, now: Date): Promise<Found[]> {
    const { speedLimit: limit, distanceUnit: unit } = await tx.companySettings.findUniqueOrThrow({
      where: { companyId },
    });
    if (limit === 0) {
      return [];
    }
    const shifts = await tx.driverShift.findMany({
      where: { companyId, endedAt: null },
      include: { run: { include: RUN_INCLUDE } },
    });
    const watched = shifts.filter(
      (shift) => shift.driverId === shift.run.driverId && isDuringShift(now, shift),
    );
    if (watched.length === 0) {
      return [];
    }
    const fast = await tx.driverPosition.findMany({
      where: {
        companyId,
        shiftId: { in: watched.map(({ id }) => id) },
        speed: { gte: fasterThan(limit, unit) },
      },
      select: { shiftId: true, recordedAt: true, speed: true },
      orderBy: { recordedAt: 'asc' },
    });
    return watched.flatMap(({ id, run }) => {
      const speeding = lastSpeeding(
        fast.flatMap(({ shiftId, recordedAt, speed }) =>
          shiftId === id && speed !== null ? [{ recordedAt, speed }] : [],
        ),
        now,
      );
      return speeding === null
        ? []
        : [
            {
              kind: 'SPEED' as const,
              subjectId: id,
              moment: speeding.since,
              ...aboutRun(run),
              problem: null,
              speed: { top: speedIn(speeding.top, unit), limit, unit },
            },
          ];
    });
  }

  /**
   * The plan was changed after the driver has read it. Who has never opened the app does not use
   * it, so only the other alerts watch over them.
   */
  private async unreadChanges(tx: Transaction, companyId: string, now: Date): Promise<Found[]> {
    const where = {
      status: { in: ['PLANNED', 'ACTIVE'] },
      driver: { membership: { isNot: null } },
      readings: { some: {} },
      // The day of the company can be one behind, and a night shift belongs to the day before.
      serviceDate: {
        gte: new Date(now.getTime() - 3 * DAY_MS),
        lte: new Date(now.getTime() + DAY_MS),
      },
    } as const satisfies Prisma.RunWhereInput;
    const [{ timezone }, runs, trips] = await together(
      () => tx.companySettings.findUniqueOrThrow({ where: { companyId } }),
      () =>
        tx.run.findMany({
          where: { companyId, ...where },
          include: {
            ...RUN_INCLUDE,
            vehicle: true,
            garage: true,
            readings: true,
            shifts: { where: { endedAt: null } },
          },
        }),
      () =>
        tx.trip.findMany({
          where: { companyId, run: where },
          include: {
            member: true,
            levelOfService: true,
            stops: { orderBy: { position: 'asc' } },
          },
        }),
    );
    const today = toLocal(now, timezone).day;
    return runs.flatMap((run) => {
      const reading = run.readings.find(({ driverId }) => driverId === run.driverId);
      const own = trips.filter(({ runId }) => runId === run.id);
      if (
        reading === undefined ||
        !hasToBeRead(run, today) ||
        reading.planVersion === planVersion(run, own)
      ) {
        return [];
      }
      const unread = {
        changedAt: planChangedAt(run, own, reading),
        isOnShift: run.shifts.some(
          (shift) => shift.driverId === run.driverId && isDuringShift(now, shift),
        ),
        pickups: own
          .filter(({ status }) => status === 'ASSIGNED' || isCancelled(status))
          .map(({ pickupAt }) => pickupAt)
          .filter((pickupAt) => pickupAt !== null),
      };
      return needsCall(unread, now)
        ? [
            {
              kind: 'NOT_READ' as const,
              subjectId: run.id,
              moment: reading.readAt,
              ...aboutRun(run),
              problem: null,
            },
          ]
        : [];
    });
  }

  private async problems(tx: Transaction, companyId: string): Promise<Found[]> {
    const incidents = await tx.incident.findMany({
      where: { companyId, status: 'OPEN', runId: { not: null } },
      include: { run: { include: RUN_INCLUDE }, trip: { include: TRIP_INCLUDE } },
    });
    return incidents.flatMap(({ id, createdAt, run, trip, type, description }) =>
      run === null
        ? []
        : [
            {
              kind: 'PROBLEM' satisfies AlertKind,
              subjectId: id,
              moment: createdAt,
              ...(trip === null ? aboutRun(run) : { ...aboutTrip(trip), ...runOf(run) }),
              problem: { type, description },
            },
          ],
    );
  }
}

/**
 * A will-call also gets a time when the office plans it ahead. The passenger is ready only after
 * they were brought there, or without a trip there on the day itself.
 */
function readySince(
  trip: { serviceDate: Date; outboundTrip: { droppedOffAt: Date | null } | null },
  released: Date,
  timezone: string,
): Date | null {
  const isReady =
    trip.outboundTrip === null
      ? toLocal(released, timezone).day >= dayOf(trip.serviceDate)
      : trip.outboundTrip.droppedOffAt !== null && trip.outboundTrip.droppedOffAt <= released;
  return isReady ? released : null;
}

const runOf = (run: RunRow | null) => ({
  run: run && {
    id: run.id,
    name: run.name,
    driverName: run.driver && personName(run.driver),
    driverPhone: run.driver?.phone ?? null,
  },
  driverDispatcherIds: run?.driver?.dispatchers.map(({ userId }) => userId) ?? [],
});

const aboutRun = (run: RunRow) => ({
  ...runOf(run),
  day: dayOf(run.serviceDate),
  trip: null,
  dispatcherIds: [],
  speed: null,
});

const aboutTrip = (row: TripRow) => ({
  ...runOf(row.run),
  day: dayOf(row.serviceDate),
  trip: {
    id: row.id,
    number: row.number,
    memberName: personName(row.member),
    memberPhone: row.member.mobile ?? row.member.phone,
    status: row.status,
  },
  dispatcherIds: row.dispatchers.map(({ userId }) => userId),
  speed: null,
});
