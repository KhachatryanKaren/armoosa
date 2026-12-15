import type { Dispatchers, Responsible } from '@armoosa/contracts';
import type { Transaction } from '@armoosa/database';
import { can, isPermission } from '@armoosa/domain';
import { Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import type { Member } from '../auth/access.js';
import { invalid, notFound } from '../common/app-error.js';
import { personName } from '../trips/trip-data.js';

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

  setForDriver(member: Member, driverId: string, { userIds }: Responsible): Promise<void> {
    const { companyId } = member;
    return member.run(async (tx) => {
      // Two people saving at the same moment wait for each other.
      await tx.$queryRaw`SELECT id FROM "driver" WHERE id = ${driverId}::uuid FOR UPDATE`;
      const driver = await tx.driver.findFirst({
        where: { id: driverId, companyId },
        include: { dispatchers: true },
      });
      if (driver === null) {
        throw notFound();
      }
      const before = driver.dispatchers.map(({ userId }) => userId);
      if (await this.record(tx, member, 'driver', driverId, before, userIds)) {
        await tx.driverDispatcher.deleteMany({ where: { companyId, driverId } });
        await tx.driverDispatcher.createMany({
          data: userIds.map((userId) => ({ companyId, driverId, userId })),
        });
      }
    });
  }

  setForTrip(member: Member, tripId: string, { userIds }: Responsible): Promise<void> {
    const { companyId } = member;
    return member.run(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "trip" WHERE id = ${tripId}::uuid FOR UPDATE`;
      const trip = await tx.trip.findFirst({
        where: { id: tripId, companyId },
        include: { dispatchers: true },
      });
      if (trip === null) {
        throw notFound();
      }
      const before = trip.dispatchers.map(({ userId }) => userId);
      if (await this.record(tx, member, 'trip', tripId, before, userIds)) {
        await tx.tripDispatcher.deleteMany({ where: { companyId, tripId } });
        await tx.tripDispatcher.createMany({
          data: userIds.map((userId) => ({ companyId, tripId, userId })),
        });
      }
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

  /** Checks the new people and writes the change to the history. `false` when nothing changes. */
  private async record(
    tx: Transaction,
    member: Member,
    entityType: 'driver' | 'trip',
    entityId: string,
    before: readonly string[],
    after: readonly string[],
  ): Promise<boolean> {
    if (before.length === after.length && after.every((id) => before.includes(id))) {
      return false;
    }
    const people = await this.people(tx, member.companyId);
    const allowed = people.filter(
      ({ userId, canDispatch }) => canDispatch || before.includes(userId),
    );
    if (after.some((id) => allowed.every(({ userId }) => userId !== id))) {
      throw invalid({ userIds: 'cannot_dispatch' });
    }
    const namesOf = (ids: readonly string[]) =>
      people.filter(({ userId }) => ids.includes(userId)).map(({ name }) => name);
    await this.audit.record(tx, member, {
      action: 'UPDATE',
      entityType,
      entityId,
      before: { dispatchers: namesOf(before) },
      after: { dispatchers: namesOf(after) },
    });
    return true;
  }
}
