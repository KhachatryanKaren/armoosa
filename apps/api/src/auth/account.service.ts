import type { ChangeNameInput, ChangePasswordInput, SignedInDevice } from '@armoosa/contracts';
import type { Transaction } from '@armoosa/database';
import { Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { notFound, unauthenticated } from '../common/app-error.js';
import type { Device } from '../common/device.js';
import { DatabaseService } from '../database/database.service.js';
import { passwordChangedEmail } from '../email/email-texts.js';
import { EmailService } from '../email/email.service.js';
import { hashPassword } from './passwords.js';
import type { AccessClaims } from './tokens.js';
import { TwoStepService } from './two-step.service.js';

/** What a signed-in person can do with their own login. */
@Injectable()
export class AccountService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
    private readonly twoStep: TwoStepService,
    private readonly email: EmailService,
  ) {}

  devices(claims: AccessClaims): Promise<SignedInDevice[]> {
    return this.run(claims, async (tx) => {
      const sessions = await tx.session.findMany({
        where: { userId: claims.userId, revokedAt: null, expiresAt: { gt: new Date() } },
        orderBy: { rotatedAt: 'desc' },
      });
      return sessions.map(({ id, userAgent, ip, createdAt, rotatedAt }) => ({
        id,
        isCurrent: id === claims.sessionId,
        userAgent,
        ip,
        signedInAt: createdAt.toISOString(),
        lastUsedAt: rotatedAt.toISOString(),
      }));
    });
  }

  signOutDevice(claims: AccessClaims, id: string): Promise<void> {
    return this.run(claims, async (tx) => {
      const closed = await tx.session.updateMany({
        where: { id, userId: claims.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      if (closed.count === 0) {
        throw notFound();
      }
    });
  }

  signOutOthers(claims: AccessClaims): Promise<void> {
    return this.run(claims, (tx) => this.closeOthers(tx, claims));
  }

  /** Older events in the change history keep the name of their time. */
  changeName(claims: AccessClaims, name: ChangeNameInput, device: Device): Promise<void> {
    const { userId } = claims;
    return this.run(claims, async (tx) => {
      const { firstName, lastName } = await tx.user.findUniqueOrThrow({ where: { id: userId } });
      if (firstName === name.firstName && lastName === name.lastName) {
        return;
      }
      await tx.user.update({ where: { id: userId }, data: name });
      await this.audit.recordForPerson(tx, userId, device, { firstName, lastName }, name);
    });
  }

  /** Every other device must sign in again: somebody may know the old password. */
  async changePassword(
    claims: AccessClaims,
    { password, newPassword, code }: ChangePasswordInput,
    device: Device,
  ): Promise<void> {
    const { userId } = claims;
    const { email } = await this.twoStep.identify(userId, password, code);
    const passwordHash = await hashPassword(newPassword);
    await this.run(claims, async (tx) => {
      await tx.user.update({ where: { id: userId }, data: { passwordHash } });
      await this.closeOthers(tx, claims);
      await this.audit.recordForPerson(tx, userId, device, {}, { newPassword: true });
    });
    await this.email.send(email, passwordChangedEmail());
  }

  private async closeOthers(tx: Transaction, { userId, sessionId }: AccessClaims): Promise<void> {
    await tx.session.updateMany({
      where: { userId, id: { not: sessionId }, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  /** The access token of a signed-out device lives a few minutes longer. It can do nothing here. */
  private run<T>(
    { userId, sessionId }: AccessClaims,
    work: (tx: Transaction) => Promise<T>,
  ): Promise<T> {
    return this.database.run({ userId }, async (tx) => {
      const open = await tx.session.count({
        where: { id: sessionId, userId, revokedAt: null, user: { disabledAt: null } },
      });
      if (open === 0) {
        throw unauthenticated();
      }
      return work(tx);
    });
  }
}
