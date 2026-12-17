import type {
  AcceptInvitationInput,
  InvitationPreview,
  LoginInput,
  RegisterInput,
  Session,
} from '@armoosa/contracts';
import { actAs, isUniqueViolation, together, type Transaction, type User } from '@armoosa/database';
import { ALL_PERMISSIONS, effectivePermissions, isPermission } from '@armoosa/domain';
import { HttpStatus, Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { AuditService } from '../audit/audit.service.js';
import { AppError, conflict, unauthenticated } from '../common/app-error.js';
import type { Device } from '../common/device.js';
import { newCompany, slugForAttempt } from '../companies/new-company.js';
import { DatabaseService } from '../database/database.service.js';
import { hashPassword, verifyPassword } from './passwords.js';
import {
  createSecretToken,
  hashToken,
  nextSecretToken,
  SESSION_SECONDS,
  signAccessToken,
} from './tokens.js';
import { TwoStepService } from './two-step.service.js';

/** Two tabs can refresh at the same moment. The slower one still has the old token. */
const REFRESH_GRACE_MS = 30_000;

const REGISTER_ATTEMPTS = 5;

export interface IssuedTokens {
  readonly accessToken: string;
  /** Missing when another tab has just received the new one. */
  readonly refreshToken?: string;
}

const wrongLogin = () =>
  new AppError(HttpStatus.UNAUTHORIZED, 'wrong_login', 'The email or password is not correct');
const invalidInvitation = () =>
  new AppError(HttpStatus.NOT_FOUND, 'invalid_invitation', 'The invitation is no longer valid');

const sessionEnd = () => new Date(Date.now() + SESSION_SECONDS * 1000);

@Injectable()
export class AuthService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
    private readonly twoStep: TwoStepService,
  ) {}

  async login(input: LoginInput, device: Device): Promise<IssuedTokens> {
    const user = await this.identify(input);
    return this.database.run({ userId: user.id }, (tx) => this.openSession(tx, user.id, device));
  }

  /** Creates a company with its owner and signs the owner in. */
  async register(input: RegisterInput, device: Device): Promise<IssuedTokens> {
    const passwordHash = await hashPassword(input.password);
    for (let attempt = 0; ; attempt += 1) {
      try {
        return await this.createCompany(input, passwordHash, attempt, device);
      } catch (error) {
        // Other companies are hidden here, so only saving can show that an address is taken.
        if (!isUniqueViolation(error) || attempt + 1 === REGISTER_ATTEMPTS) {
          throw error;
        }
      }
    }
  }

  /**
   * Exchanges a refresh token for new tokens. An old token used again ends the session, except
   * with the same renewal id: that is the same device, which did not receive the answer.
   */
  async refresh(refreshToken: string, renewalId: string = randomUUID()): Promise<IssuedTokens> {
    const tokenHash = hashToken(refreshToken);
    const next = nextSecretToken(refreshToken, renewalId);
    const nextHash = hashToken(next);

    const result = await this.database.run({ tokenHash }, async (tx) => {
      const session = await tx.session.findFirst({
        where: { OR: [{ tokenHash }, { previousTokenHash: tokenHash }] },
      });
      if (session === null || session.revokedAt !== null || session.expiresAt <= new Date()) {
        return null;
      }

      await actAs(tx, { userId: session.userId });
      const user = await tx.user.findUnique({ where: { id: session.userId } });
      if (user === null || user.disabledAt !== null) {
        return null;
      }

      const claims = { userId: session.userId, sessionId: session.id };
      // The old hash is part of the condition, so only one of two parallel requests wins.
      const rotated = await tx.session.updateMany({
        where: { id: session.id, tokenHash },
        data: {
          tokenHash: nextHash,
          previousTokenHash: tokenHash,
          rotatedAt: new Date(),
          expiresAt: sessionEnd(),
        },
      });
      if (rotated.count === 1) {
        return { claims, refreshToken: next };
      }

      const current = await tx.session.findUniqueOrThrow({ where: { id: session.id } });
      if (current.tokenHash === nextHash) {
        return { claims, refreshToken: next };
      }
      if (Date.now() - current.rotatedAt.getTime() <= REFRESH_GRACE_MS) {
        return { claims };
      }
      await tx.session.update({ where: { id: session.id }, data: { revokedAt: new Date() } });
      return null;
    });

    // Thrown outside the transaction: an error inside would undo the revocation.
    if (result === null) {
      throw unauthenticated();
    }
    const { claims, ...tokens } = result;
    return { accessToken: await signAccessToken(claims), ...tokens };
  }

  async logout(refreshToken: string): Promise<void> {
    const tokenHash = hashToken(refreshToken);
    await this.database.run({ tokenHash }, async (tx) => {
      const session = await tx.session.findFirst({
        where: { OR: [{ tokenHash }, { previousTokenHash: tokenHash }] },
      });
      if (session !== null) {
        await actAs(tx, { userId: session.userId });
        await tx.session.updateMany({
          where: { id: session.id, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }
    });
  }

  async session(userId: string, sessionId: string): Promise<Session> {
    const [user, memberships] = await this.database.run({ userId }, (tx) =>
      together(
        () =>
          tx.user.findFirst({
            where: {
              id: userId,
              disabledAt: null,
              sessions: { some: { id: sessionId, revokedAt: null } },
            },
          }),
        () =>
          tx.membership.findMany({
            where: { userId, company: { status: 'ACTIVE' } },
            include: { company: { include: { settings: true } } },
            orderBy: { company: { name: 'asc' } },
          }),
      ),
    );
    if (user === null) {
      throw unauthenticated();
    }

    return {
      user: {
        id: user.id,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        twoStep: user.twoStepAt !== null,
      },
      companies: memberships.map(({ company, role, permissions, jobTitle }) => ({
        id: company.id,
        name: company.name,
        slug: company.slug,
        role,
        permissions: [
          ...effectivePermissions({ role, permissions: permissions.filter(isPermission) }),
        ],
        jobTitle,
        timezone: company.settings?.timezone ?? 'UTC',
        currency: company.settings?.currency ?? 'USD',
        distanceUnit: company.settings?.distanceUnit ?? 'MILE',
        twoStepRequired: company.settings?.twoStepRequired ?? false,
      })),
    };
  }

  async previewInvitation(token: string): Promise<InvitationPreview> {
    const tokenHash = hashToken(token);
    return this.database.run({ tokenHash }, async (tx) => {
      const invitation = await this.openInvitation(tx, tokenHash);
      await actAs(tx, { companyId: invitation.companyId, email: invitation.email });
      const company = await tx.company.findUniqueOrThrow({ where: { id: invitation.companyId } });
      const account = await tx.user.findUnique({ where: { email: invitation.email } });
      return {
        companyName: company.name,
        email: invitation.email,
        firstName: invitation.firstName,
        lastName: invitation.lastName,
        role: invitation.role,
        hasAccount: account !== null,
      };
    });
  }

  async acceptInvitation(input: AcceptInvitationInput, device: Device): Promise<IssuedTokens> {
    const tokenHash = hashToken(input.token);
    // Hashing is slow on purpose, so it happens before the transaction opens.
    const newHash = input.hasAccount ? undefined : await hashPassword(input.password);
    if (input.hasAccount) {
      const { email } = await this.database.run({ tokenHash }, (tx) =>
        this.openInvitation(tx, tokenHash),
      );
      await this.identify({ ...input, email });
    }

    try {
      return await this.database.run({ tokenHash }, async (tx) => {
        const { companyId, email, role, permissions, jobTitle, driverId, id } =
          await this.openInvitation(tx, tokenHash);
        await actAs(tx, { companyId, email });

        const account = await tx.user.findUnique({ where: { email } });
        if (!input.hasAccount && account !== null) {
          throw conflict('account_exists', 'This email already has an account');
        }

        const user =
          account ??
          (await tx.user.create({
            data: {
              email,
              firstName: 'firstName' in input ? input.firstName : '',
              lastName: 'lastName' in input ? input.lastName : '',
              passwordHash: newHash ?? '',
            },
          }));

        // Guards against the same link being used twice at the same moment.
        const used = await tx.invitation.updateMany({
          where: { id, acceptedAt: null, revokedAt: null },
          data: { acceptedAt: new Date() },
        });
        if (used.count === 0) {
          throw invalidInvitation();
        }

        if (
          driverId !== null &&
          (await tx.membership.count({ where: { companyId, driverId } })) > 0
        ) {
          throw conflict('driver_connected', 'This driver already has a login');
        }
        const membership = await tx.membership.create({
          data: { companyId, userId: user.id, role, permissions, jobTitle, driverId },
        });
        await this.audit.record(
          tx,
          { companyId, userId: user.id, actorName: `${user.firstName} ${user.lastName}`, device },
          {
            action: 'CREATE',
            entityType: 'team_member',
            entityId: membership.id,
            after: { email, role, permissions, jobTitle, driverId },
          },
        );

        await actAs(tx, { userId: user.id });
        return this.openSession(tx, user.id, device);
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw conflict('already_member', 'This person is already in the company');
      }
      throw error;
    }
  }

  /** Checks the password, and the code of a person who uses two-step login. */
  private async identify({ email, password, code }: LoginInput): Promise<User> {
    const user = await this.database.run({ email }, (tx) =>
      tx.user.findUnique({ where: { email } }),
    );
    const correct = await verifyPassword(user?.passwordHash, password);
    if (user === null || !correct || user.disabledAt !== null) {
      throw wrongLogin();
    }
    if (user.twoStepAt !== null) {
      await this.twoStep.check(user.id, code);
    }
    return user;
  }

  private createCompany(
    { companyName, firstName, lastName, email, timezone }: RegisterInput,
    passwordHash: string,
    attempt: number,
    device: Device,
  ): Promise<IssuedTokens> {
    const companyId = randomUUID();
    return this.database.run({ companyId, email }, async (tx) => {
      if ((await tx.user.findUnique({ where: { email } })) !== null) {
        throw conflict('email_registered', 'This email already has an account', {
          email: 'email_registered',
        });
      }
      const user = await tx.user.create({ data: { email, firstName, lastName, passwordHash } });
      const slug = slugForAttempt(companyName, attempt);
      await tx.company.create({
        data: { id: companyId, ...newCompany({ name: companyName, slug, timezone }) },
      });
      await tx.membership.create({
        data: { companyId, userId: user.id, role: 'OWNER', permissions: [...ALL_PERMISSIONS] },
      });
      await this.audit.record(
        tx,
        { companyId, userId: user.id, actorName: `${firstName} ${lastName}`, device },
        {
          action: 'CREATE',
          entityType: 'company',
          entityId: companyId,
          after: { name: companyName, email, timezone },
        },
      );

      await actAs(tx, { userId: user.id });
      return this.openSession(tx, user.id, device);
    });
  }

  private async openInvitation(tx: Transaction, tokenHash: string) {
    const invitation = await tx.invitation.findFirst({
      where: { tokenHash, acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() } },
    });
    if (invitation === null) {
      throw invalidInvitation();
    }
    return invitation;
  }

  private async openSession(
    tx: Transaction,
    userId: string,
    device: Device,
  ): Promise<IssuedTokens> {
    const refreshToken = createSecretToken();
    const session = await tx.session.create({
      data: { userId, tokenHash: hashToken(refreshToken), expiresAt: sessionEnd(), ...device },
    });
    return {
      accessToken: await signAccessToken({ userId, sessionId: session.id }),
      refreshToken,
    };
  }
}
