import type { ResetPasswordInput } from '@armoosa/contracts';
import type { User } from '@armoosa/database';
import { HttpStatus, Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { AppError } from '../common/app-error.js';
import type { Device } from '../common/device.js';
import { env } from '../config/env.js';
import { DatabaseService } from '../database/database.service.js';
import { passwordChangedEmail, resetEmail } from '../email/email-texts.js';
import { EmailService } from '../email/email.service.js';
import { ErrorReports } from '../errors/error-reports.js';
import { hashPassword } from './passwords.js';
import { hashToken, signResetToken, verifyResetToken } from './tokens.js';
import { TwoStepService } from './two-step.service.js';

const MOST_EMAILS = 3;
const EMAILS_MS = 60 * 60_000;
/** The list is cleaned when it is longer, so it cannot fill the memory. */
const CLEAN_ABOVE = 1000;

const invalidReset = () =>
  new AppError(HttpStatus.NOT_FOUND, 'invalid_reset', 'The link is no longer valid');

/**
 * A new password for a person who forgot the old one. The link is signed and names the old
 * password hash, so it stops working as soon as the password changes. Nothing is stored.
 */
@Injectable()
export class PasswordResetService {
  /** In memory, like the limit per address. Several API servers will need a shared store. */
  private readonly sent = new Map<string, { count: number; until: number }>();

  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
    private readonly twoStep: TwoStepService,
    private readonly email: EmailService,
    private readonly reports: ErrorReports,
  ) {}

  /** Returns at once: the time of the answer must not show whether the account exists. */
  request(email: string): void {
    if (this.isAllowed(email)) {
      this.sendLink(email).catch((error: unknown) => {
        this.reports.failed('A password link could not be sent', error);
      });
    }
  }

  async reset({ token, newPassword, code }: ResetPasswordInput, device: Device): Promise<void> {
    const claims = await verifyResetToken(token);
    if (claims === null) {
      throw invalidReset();
    }
    const { userId } = claims;
    const user = await this.database.run({ userId }, (tx) =>
      tx.user.findUnique({ where: { id: userId, disabledAt: null } }),
    );
    if (user === null || hashToken(user.passwordHash) !== claims.oldPassword) {
      throw invalidReset();
    }
    if (user.twoStepAt !== null) {
      await this.twoStep.check(userId, code);
    }
    await this.save(user, await hashPassword(newPassword), device);
    await this.email.send(user.email, passwordChangedEmail());
  }

  private async save(user: User, passwordHash: string, device: Device): Promise<void> {
    const userId = user.id;
    await this.database.run({ userId }, async (tx) => {
      // The old hash is part of the condition, so the same link cannot be used twice at once.
      const saved = await tx.user.updateMany({
        where: { id: userId, passwordHash: user.passwordHash },
        data: { passwordHash },
      });
      if (saved.count === 0) {
        throw invalidReset();
      }
      await tx.session.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await this.audit.recordForPerson(tx, userId, device, {}, { newPassword: true });
    });
  }

  private async sendLink(email: string): Promise<void> {
    const user = await this.database.run({ email }, (tx) =>
      tx.user.findUnique({ where: { email, disabledAt: null } }),
    );
    if (user !== null) {
      const oldPassword = hashToken(user.passwordHash);
      const token = await signResetToken({ userId: user.id, oldPassword });
      // Behind `#`, so the secret is never sent to a server or written to its logs.
      await this.email.send(email, resetEmail(`${env.WEB_URL}/reset-password#${token}`));
    }
  }

  /** A few emails per hour to one address, so nobody can fill a mailbox. */
  private isAllowed(email: string): boolean {
    const now = Date.now();
    if (this.sent.size > CLEAN_ABOVE) {
      for (const [key, { until }] of this.sent) {
        if (until <= now) {
          this.sent.delete(key);
        }
      }
    }
    const known = this.sent.get(email);
    const current =
      known === undefined || known.until <= now ? { count: 0, until: now + EMAILS_MS } : known;
    current.count += 1;
    this.sent.set(email, current);
    return current.count <= MOST_EMAILS;
  }
}
