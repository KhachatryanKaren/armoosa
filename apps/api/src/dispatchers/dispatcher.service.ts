import type { Dispatchers, ManyResponsible, Responsible } from '@armoosa/contracts';
import type { Transaction } from '@armoosa/database';
import { can, isPermission } from '@armoosa/domain';
import { Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import type { Member } from '../auth/access.js';
import { invalid, notFound } from '../common/app-error.js';
import { personName } from '../trips/trip-data.js';

interface Looked {
  readonly id: string;
  readonly dispatchers: readonly { readonly userId: string }[];
}

/** Says which people look after which drivers and trips. */
@Injectable()
export class DispatcherService {
  constructor(private readonly audit: AuditService) {}

  list({ companyId, run }: Member): Promise<Dispatchers> {
    return run((tx) => this.people(tx, companyId));
  }

  ofDriver({ companyId, run }: Member, driverId: string): Promise<Responsible> {
    return run(async (tx) => {
      const driver = await tx.driver.findFirst({
        where: { id: driverId, companyId },
        include: { dispatchers: true },
      });
      if (driver === null) {
        throw notFound();
      }
      return { userIds: driver.dispatchers.map(({ userId }) => userId) };
    });
  }

  setForDrivers(member: Member, { ids, userIds }: ManyResponsible): Promise<void> {
    const { companyId } = member;
    return member.run(async (tx) => {
      // Two people saving at the same moment wait for each other.
      await tx.$queryRaw`SELECT id FROM "driver" WHERE id = ANY(${ids}::uuid[]) ORDER BY id FOR UPDATE`;
      const drivers = await tx.driver.findMany({
        where: { id: { in: ids }, companyId },
        include: { dispatchers: true },
      });
      const changed = await this.record(tx, member, 'driver', ids, drivers, userIds);
      await tx.driverDispatcher.deleteMany({ where: { companyId, driverId: { in: changed } } });
      await tx.driverDispatcher.createMany({
        data: changed.flatMap((driverId) =>
          userIds.map((userId) => ({ companyId, driverId, userId })),
        ),
      });
    });
  }

  setForTrips(member: Member, { ids, userIds }: ManyResponsible): Promise<void> {
    const { companyId } = member;
    return member.run(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "trip" WHERE id = ANY(${ids}::uuid[]) ORDER BY id FOR UPDATE`;
      const trips = await tx.trip.findMany({
        where: { id: { in: ids }, companyId },
        include: { dispatchers: true },
      });
      const changed = await this.record(tx, member, 'trip', ids, trips, userIds);
      await tx.tripDispatcher.deleteMany({ where: { companyId, tripId: { in: changed } } });
      await tx.tripDispatcher.createMany({
        data: changed.flatMap((tripId) => userIds.map((userId) => ({ companyId, tripId, userId }))),
      });
    });
  }

  private async people(tx: Transaction, companyId: string): Promise<Dispatchers> {
    const members = await tx.membership.findMany({
      where: { companyId, role: { not: 'DRIVER' } },
      include: { user: true },
      orderBy: [{ user: { firstName: 'asc' } }, { id: 'asc' }],
    });
    return members.map(({ userId, user, role, permissions }) => ({
      userId,
      name: personName(user),
      canDispatch: can({ role, permissions: permissions.filter(isPermission) }, 'dispatch:view'),
    }));
  }

  /** Checks the new people and writes the changes to the history. Returns what has to change. */
  private async record(
    tx: Transaction,
    member: Member,
    entityType: 'driver' | 'trip',
    ids: readonly string[],
    rows: readonly Looked[],
    after: readonly string[],
  ): Promise<string[]> {
    if (rows.length !== ids.length) {
      throw notFound();
    }
    const changed = rows
      .map(({ id, dispatchers }) => ({ id, before: dispatchers.map(({ userId }) => userId) }))
      .filter(
        ({ before }) =>
          before.length !== after.length || !after.every((userId) => before.includes(userId)),
      );
    if (changed.length === 0) {
      return [];
    }
    const people = await this.people(tx, member.companyId);
    const mayStart = new Set(people.filter((one) => one.canDispatch).map(({ userId }) => userId));
    // Somebody who lost the access can stay where they are, but is not added anywhere.
    if (
      changed.some(({ before }) => after.some((id) => !mayStart.has(id) && !before.includes(id)))
    ) {
      throw invalid({ userIds: 'cannot_dispatch' });
    }
    const namesOf = (userIds: readonly string[]) =>
      people.filter(({ userId }) => userIds.includes(userId)).map(({ name }) => name);
    await this.audit.recordMany(
      tx,
      member,
      changed.map(({ id, before }) => ({
        action: 'UPDATE' as const,
        entityType,
        entityId: id,
        before: { dispatchers: namesOf(before) },
        after: { dispatchers: namesOf(after) },
      })),
    );
    return changed.map(({ id }) => id);
  }
}
