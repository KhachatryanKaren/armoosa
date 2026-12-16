import type { AccessInput, CreatedInvitation, InviteInput, Team } from '@armoosa/contracts';
import { actAs, type Prisma, type Transaction } from '@armoosa/database';
import {
  canManage,
  isPermission,
  missingToGrant,
  normalizePermissions,
  type Permission,
  type Role,
} from '@armoosa/domain';
import { Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import type { Member } from '../auth/access.js';
import { createSecretToken, hashToken } from '../auth/tokens.js';
import { conflict, forbidden, invalid, notFound } from '../common/app-error.js';

const INVITATION_MS = 24 * 60 * 60 * 1000;

const driverName = (driver: { firstName: string; lastName: string } | null) =>
  driver && `${driver.firstName} ${driver.lastName}`;

const person = <T extends { role: Role; permissions: string[] }>({ role, permissions }: T) => ({
  role,
  permissions: permissions.filter(isPermission),
});

const toInvitation = (invitation: Prisma.InvitationGetPayload<{ include: { driver: true } }>) => ({
  id: invitation.id,
  email: invitation.email,
  firstName: invitation.firstName,
  lastName: invitation.lastName,
  expiresAt: invitation.expiresAt.toISOString(),
  driverId: invitation.driverId,
  driverName: driverName(invitation.driver),
  ...person(invitation),
});

/** Drivers only use the driver app, so office permissions are never stored for them. */
function grantedAccess(
  member: Member,
  { role, permissions, driverId }: AccessInput,
): { role: AccessInput['role']; permissions: Permission[]; driverId: string | null } {
  const access = {
    role,
    permissions: role === 'DRIVER' ? [] : normalizePermissions(permissions),
    driverId: role === 'DRIVER' ? driverId : null,
  };
  if (missingToGrant(member, access).length > 0) {
    throw forbidden('You cannot give access that you do not have');
  }
  return access;
}

@Injectable()
export class TeamService {
  constructor(private readonly audit: AuditService) {}

  list({ companyId, run }: Member): Promise<Team> {
    return run(async (tx) => {
      const members = await tx.membership.findMany({
        where: { companyId },
        include: { user: true, driver: true },
        orderBy: { id: 'asc' },
      });
      const invitations = await tx.invitation.findMany({
        where: { companyId, acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() } },
        include: { driver: true },
        orderBy: { id: 'desc' },
      });
      return {
        members: members.map((membership) => ({
          id: membership.id,
          userId: membership.userId,
          email: membership.user.email,
          firstName: membership.user.firstName,
          lastName: membership.user.lastName,
          twoStep: membership.user.twoStepAt !== null,
          driverId: membership.driverId,
          driverName: driverName(membership.driver),
          ...person(membership),
        })),
        invitations: invitations.map(toInvitation),
      };
    });
  }

  async invite(member: Member, input: InviteInput): Promise<CreatedInvitation> {
    const { companyId } = member;
    const { email, firstName, lastName } = input;
    const access = grantedAccess(member, input);
    const token = createSecretToken();

    return member.run(async (tx) => {
      const joined = await tx.membership.count({ where: { companyId, user: { email } } });
      if (joined > 0) {
        throw conflict('already_member', 'This person is already in the company', {
          email: 'already_member',
        });
      }
      await this.checkDriver(tx, companyId, access.driverId, null);
      // Only the newest link works.
      await tx.invitation.updateMany({
        where: { companyId, email, acceptedAt: null, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      const invitation = await tx.invitation.create({
        data: {
          companyId,
          email,
          firstName,
          lastName,
          ...access,
          tokenHash: hashToken(token),
          invitedById: member.userId,
          expiresAt: new Date(Date.now() + INVITATION_MS),
        },
        include: { driver: true },
      });
      await this.audit.record(tx, member, {
        action: 'CREATE',
        entityType: 'invitation',
        entityId: invitation.id,
        after: { email, firstName, lastName, ...access },
      });
      return { invitation: toInvitation(invitation), token };
    });
  }

  revokeInvitation(member: Member, id: string): Promise<void> {
    const { companyId } = member;
    return member.run(async (tx) => {
      const invitation = await tx.invitation.findFirst({
        where: { id, companyId, acceptedAt: null, revokedAt: null },
      });
      if (invitation === null) {
        throw notFound();
      }
      if (!canManage(member, person(invitation))) {
        throw forbidden();
      }
      await tx.invitation.update({ where: { id }, data: { revokedAt: new Date() } });
      await this.audit.record(tx, member, {
        action: 'DELETE',
        entityType: 'invitation',
        entityId: id,
        before: { email: invitation.email },
      });
    });
  }

  changeAccess(member: Member, id: string, input: AccessInput): Promise<void> {
    return member.run(async (tx) => {
      const { before, email } = await this.findManaged(tx, member, id);
      const after = grantedAccess(member, input);
      await this.checkDriver(tx, member.companyId, after.driverId, id);
      await tx.membership.update({ where: { id }, data: after });
      await this.audit.record(tx, member, {
        action: 'UPDATE',
        entityType: 'team_member',
        entityId: id,
        before: { email, ...before },
        after: { email, ...after },
      });
    });
  }

  /** Ends the login on every device, also for other companies: it is one login. */
  signOut(member: Member, id: string): Promise<void> {
    return member.run(async (tx) => {
      const { email, userId } = await this.findManaged(tx, member, id);
      await this.audit.record(tx, member, {
        action: 'UPDATE',
        entityType: 'team_member',
        entityId: id,
        before: { email },
        after: { email, signedOut: true },
      });
      // Only the person can reach their sessions, so the rights checked above come first.
      await actAs(tx, { userId });
      await tx.session.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    });
  }

  remove(member: Member, id: string): Promise<void> {
    return member.run(async (tx) => {
      const { before, email } = await this.findManaged(tx, member, id);
      await tx.membership.delete({ where: { id } });
      await this.audit.record(tx, member, {
        action: 'DELETE',
        entityType: 'team_member',
        entityId: id,
        before: { email, ...before },
      });
    });
  }

  /** One login for each driver, and only a driver of this company. */
  private async checkDriver(
    tx: Transaction,
    companyId: string,
    driverId: string | null,
    membershipId: string | null,
  ): Promise<void> {
    if (driverId === null) {
      return;
    }
    const driver = await tx.driver.findFirst({
      where: { id: driverId, companyId },
      include: { membership: true },
    });
    if (driver === null) {
      throw invalid({ driverId: 'invalid_value' });
    }
    if (driver.membership !== null && driver.membership.id !== membershipId) {
      throw conflict('driver_connected', 'This driver already has a login', {
        driverId: 'driver_connected',
      });
    }
  }

  private async findManaged(tx: Transaction, member: Member, id: string) {
    const target = await tx.membership.findFirst({
      where: { id, companyId: member.companyId },
      include: { user: true },
    });
    if (target === null) {
      throw notFound();
    }
    const before = { ...person(target), driverId: target.driverId };
    // Nobody changes their own access, so a company cannot lose its last administrator by mistake.
    if (target.userId === member.userId || !canManage(member, before)) {
      throw forbidden();
    }
    return { before, email: target.user.email, userId: target.userId };
  }
}
