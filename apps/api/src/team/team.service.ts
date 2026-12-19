import type {
  AccessInput,
  CreatedInvitation,
  IdentityInput,
  InviteInput,
  JobTitleInput,
  Team,
} from '@armoosa/contracts';
import { actAs, together, type Prisma, type Transaction } from '@armoosa/database';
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
import { clearTwoStep, endSessions } from '../auth/clear-two-step.js';
import { createSecretToken, hashToken } from '../auth/tokens.js';
import { twoStepOff, TwoStepService } from '../auth/two-step.service.js';
import { conflict, forbidden, invalid, notFound } from '../common/app-error.js';
import { env } from '../config/env.js';
import { invitationEmail, twoStepResetEmail } from '../email/email-texts.js';
import { EmailService } from '../email/email.service.js';

const INVITATION_MS = 24 * 60 * 60 * 1000;
/** An invitation that nobody answered can still be renewed for this long. */
const LISTED_MS = 30 * INVITATION_MS;

const invitationEnd = () => new Date(Date.now() + INVITATION_MS);

type InvitationRow = Prisma.InvitationGetPayload<{ include: { driver: true; company: true } }>;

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
  jobTitle: invitation.jobTitle,
  driverId: invitation.driverId,
  driverName: driverName(invitation.driver),
  ...person(invitation),
});

/** Drivers only use the driver app, so office permissions are never stored for them. */
function grantedAccess(
  member: Member,
  { role, permissions, jobTitle, driverId }: AccessInput,
): {
  role: AccessInput['role'];
  permissions: Permission[];
  jobTitle: string | null;
  driverId: string | null;
} {
  const access = {
    role,
    permissions: role === 'DRIVER' ? [] : normalizePermissions(permissions),
    jobTitle,
    driverId: role === 'DRIVER' ? driverId : null,
  };
  if (missingToGrant(member, access).length > 0) {
    throw forbidden('You cannot give access that you do not have');
  }
  return access;
}

@Injectable()
export class TeamService {
  constructor(
    private readonly audit: AuditService,
    private readonly email: EmailService,
    private readonly twoStep: TwoStepService,
  ) {}

  list({ companyId, run }: Member): Promise<Team> {
    return run(async (tx) => {
      const [members, invitations] = await together(
        () =>
          tx.membership.findMany({
            where: { companyId },
            include: { user: true, driver: true },
            orderBy: { id: 'asc' },
          }),
        () =>
          tx.invitation.findMany({
            where: {
              companyId,
              acceptedAt: null,
              revokedAt: null,
              expiresAt: { gt: new Date(Date.now() - LISTED_MS) },
            },
            include: { driver: true },
            orderBy: { id: 'desc' },
          }),
      );
      return {
        members: members.map((membership) => ({
          id: membership.id,
          userId: membership.userId,
          email: membership.user.email,
          firstName: membership.user.firstName,
          lastName: membership.user.lastName,
          twoStep: membership.user.twoStepAt !== null,
          jobTitle: membership.jobTitle,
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

    const invitation = await member.run(async (tx) => {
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
          expiresAt: invitationEnd(),
        },
        include: { driver: true, company: true },
      });
      await this.audit.record(tx, member, {
        action: 'CREATE',
        entityType: 'invitation',
        entityId: invitation.id,
        after: { email, firstName, lastName, ...access },
      });
      return invitation;
    });
    return this.deliver(invitation, token);
  }

  /** Replaces the link. The old one stops working. */
  async renewInvitation(member: Member, id: string): Promise<CreatedInvitation> {
    const token = createSecretToken();
    const invitation = await member.run(async (tx) => {
      const { email } = await this.findOpenInvitation(tx, member, id);
      const renewed = await tx.invitation.update({
        where: { id },
        data: { tokenHash: hashToken(token), expiresAt: invitationEnd() },
        include: { driver: true, company: true },
      });
      await this.audit.record(tx, member, {
        action: 'UPDATE',
        entityType: 'invitation',
        entityId: id,
        before: { email },
        after: { email, newLink: true },
      });
      return renewed;
    });
    return this.deliver(invitation, token);
  }

  revokeInvitation(member: Member, id: string): Promise<void> {
    return member.run(async (tx) => {
      const invitation = await this.findOpenInvitation(tx, member, id);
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

  /** Everybody in the office can write their own one, because it gives no rights. */
  changeOwnJobTitle(member: Member, { jobTitle }: JobTitleInput): Promise<void> {
    return member.run(async (tx) => {
      const id = member.membershipId;
      const { user, ...own } = await tx.membership.findUniqueOrThrow({
        where: { id },
        include: { user: true },
      });
      if (own.jobTitle === jobTitle) {
        return;
      }
      await tx.membership.update({ where: { id }, data: { jobTitle } });
      await this.audit.record(tx, member, {
        action: 'UPDATE',
        entityType: 'team_member',
        entityId: id,
        before: { email: user.email, jobTitle: own.jobTitle },
        after: { email: user.email, jobTitle },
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
      await endSessions(tx, userId);
    });
  }

  /**
   * For a person who lost both the phone and the recovery codes. Only an owner may do it, and
   * only when the login opens nothing but this company: it would weaken the other ones too.
   */
  async resetTwoStep(member: Member, id: string, { password, code }: IdentityInput): Promise<void> {
    if (member.role !== 'OWNER') {
      throw forbidden();
    }
    await this.twoStep.identify(member.userId, password, code);
    const { email, companyName } = await member.run(async (tx) => {
      const { email, userId } = await this.findManaged(tx, member, id);
      const company = await tx.company.findUniqueOrThrow({ where: { id: member.companyId } });
      await this.audit.record(tx, member, {
        action: 'UPDATE',
        entityType: 'team_member',
        entityId: id,
        before: { email, twoStep: true },
        after: { email, twoStep: false, signedOut: true },
      });
      // Only the person can reach their login, so the rights checked above come first.
      await actAs(tx, { userId });
      const elsewhere = await tx.membership.count({
        where: { userId, companyId: { not: member.companyId } },
      });
      if (elsewhere > 0) {
        throw conflict('login_shared', 'This login opens other companies too');
      }
      if (!(await clearTwoStep(tx, userId))) {
        throw twoStepOff();
      }
      await endSessions(tx, userId);
      return { email, companyName: company.name };
    });
    await this.email.send(email, twoStepResetEmail(`An owner of ${companyName}`));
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

  /** After saving, so a problem with the email never undoes the invitation. */
  private async deliver(invitation: InvitationRow, token: string): Promise<CreatedInvitation> {
    const { email, firstName, company } = invitation;
    const url = `${env.WEB_URL}/invite#${token}`;
    const delivery = await this.email.send(
      email,
      invitationEmail({ firstName, companyName: company.name }, url),
    );
    return { invitation: toInvitation(invitation), token, delivery };
  }

  private async findOpenInvitation(tx: Transaction, member: Member, id: string) {
    const invitation = await tx.invitation.findFirst({
      where: { id, companyId: member.companyId, acceptedAt: null, revokedAt: null },
    });
    if (invitation === null) {
      throw notFound();
    }
    if (!canManage(member, person(invitation))) {
      throw forbidden();
    }
    return invitation;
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
    const before = {
      ...person(target),
      jobTitle: target.jobTitle,
      driverId: target.driverId,
    };
    // Nobody changes their own access, so a company cannot lose its last administrator by mistake.
    if (target.userId === member.userId || !canManage(member, before)) {
      throw forbidden();
    }
    return { before, email: target.user.email, userId: target.userId };
  }
}
