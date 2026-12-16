import type { RecoveryCodes, TwoStep, TwoStepProof, TwoStepSecret } from '@armoosa/contracts';
import type { Transaction, User } from '@armoosa/database';
import { HttpStatus, Injectable } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { AuditService } from '../audit/audit.service.js';
import { AppError, conflict, unauthenticated } from '../common/app-error.js';
import type { Device } from '../common/device.js';
import { decrypt, encrypt } from '../common/encryption.js';
import { DatabaseService } from '../database/database.service.js';
import { verifyPassword } from './passwords.js';
import { hashToken, type AccessClaims } from './tokens.js';
import { createTotpSecret, matchingStep, toBase32, totpUri } from './totp.js';

/** The name shown in the authenticator app. */
const PRODUCT = 'Armoosa';
const RECOVERY_CODES = 10;
const MOST_WRONG_CODES = 5;
const BLOCK_MS = 15 * 60_000;

const codeNeeded = () =>
  new AppError(HttpStatus.UNAUTHORIZED, 'code_needed', 'This login needs a code as well');
const wrongCode = () =>
  new AppError(HttpStatus.BAD_REQUEST, 'wrong_code', 'The code is not correct', {
    code: 'wrong_code',
  });
const wrongPassword = () =>
  new AppError(HttpStatus.BAD_REQUEST, 'wrong_password', 'The password is not correct', {
    password: 'wrong_password',
  });
const codeBlocked = () =>
  new AppError(HttpStatus.FORBIDDEN, 'code_blocked', 'Too many wrong codes. Wait 15 minutes');

const secretPlace = (userId: string) => `${userId}:two_step:secret`;

/** 80 random bits: too many to guess, so a fast hash is enough here too. */
const createRecoveryCode = () => toBase32(randomBytes(10));
const readable = (code: string) => code.replace(/(.{4})(?=.)/g, '$1-');

/** The second step of the login: a code from an app on the phone. It belongs to one person. */
@Injectable()
export class TwoStepService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  read(userId: string): Promise<TwoStep> {
    return this.database.run({ userId }, async (tx) => {
      const user = await this.find(tx, userId);
      return {
        isOn: user.twoStepAt !== null,
        recoveryCodesLeft: await tx.recoveryCode.count({ where: { userId } }),
      };
    });
  }

  /** Creates a secret that does nothing until the first code from the app confirms it. */
  async start(userId: string, password: string): Promise<TwoStepSecret> {
    const user = await this.withPassword(userId, password);
    const secret = createTotpSecret();
    const sealed = encrypt(secret, secretPlace(userId));
    await this.database.run({ userId }, async (tx) => {
      // Locks the person, so a second tab cannot turn it on at the same moment.
      const open = await tx.user.updateMany({
        where: { id: userId, twoStepAt: null },
        data: { twoStepAt: null },
      });
      if (open.count === 0) {
        throw conflict('two_step_on', 'Two-step login is already on');
      }
      await tx.twoStep.deleteMany({ where: { userId } });
      await tx.twoStep.create({ data: { userId, secret: sealed } });
    });
    return { secret, uri: totpUri(secret, user.email, PRODUCT) };
  }

  /** Turns it on. Every other device must sign in again, with a code. */
  confirm(
    { userId, sessionId }: AccessClaims,
    code: string,
    device: Device,
  ): Promise<RecoveryCodes> {
    return this.database.run({ userId }, async (tx) => {
      const turnedOn = await tx.user.updateMany({
        where: { id: userId, twoStepAt: null },
        data: { twoStepAt: new Date() },
      });
      if (turnedOn.count === 0) {
        throw conflict('two_step_on', 'Two-step login is already on');
      }
      const waiting = await tx.twoStep.findUnique({ where: { userId } });
      if (waiting === null) {
        throw conflict('two_step_not_started', 'Start again');
      }
      const step = matchingStep(decrypt(waiting.secret, secretPlace(userId)), code, 0);
      if (step === null) {
        throw wrongCode();
      }
      await tx.twoStep.update({ where: { userId }, data: { lastStep: step } });
      await tx.session.updateMany({
        where: { userId, id: { not: sessionId }, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      const codes = await this.replaceRecoveryCodes(tx, userId);
      await this.audit.recordForPerson(tx, userId, device, { twoStep: false }, { twoStep: true });
      return codes;
    });
  }

  async renewRecoveryCodes(
    userId: string,
    proof: TwoStepProof,
    device: Device,
  ): Promise<RecoveryCodes> {
    await this.prove(userId, proof);
    return this.database.run({ userId }, async (tx) => {
      const codes = await this.replaceRecoveryCodes(tx, userId);
      await this.audit.recordForPerson(tx, userId, device, {}, { newRecoveryCodes: true });
      return codes;
    });
  }

  async turnOff(userId: string, proof: TwoStepProof, device: Device): Promise<void> {
    await this.prove(userId, proof);
    await this.database.run({ userId }, async (tx) => {
      await tx.user.update({ where: { id: userId }, data: { twoStepAt: null } });
      await tx.twoStep.deleteMany({ where: { userId } });
      await tx.recoveryCode.deleteMany({ where: { userId } });
      await this.audit.recordForPerson(tx, userId, device, { twoStep: true }, { twoStep: false });
    });
  }

  /**
   * Checks the second step of a person whose password is already checked. A few wrong codes
   * block it for a while: six digits alone would be guessed from many addresses.
   */
  async check(userId: string, code: string | undefined): Promise<void> {
    if (code === undefined) {
      throw codeNeeded();
    }
    const result = await this.database.run({ userId }, async (tx) => {
      const now = new Date();
      // Counted as wrong before it is checked. The changed row stays locked until the end,
      // so codes sent together are checked one after another.
      const open = await tx.twoStep.updateMany({
        where: { userId, OR: [{ blockedUntil: null }, { blockedUntil: { lte: now } }] },
        data: { wrongCodes: { increment: 1 } },
      });
      if (open.count === 0) {
        return 'blocked';
      }
      const { secret, lastStep, wrongCodes } = await tx.twoStep.findUniqueOrThrow({
        where: { userId },
      });
      const step = matchingStep(decrypt(secret, secretPlace(userId)), code, lastStep);
      const isRight =
        step !== null ||
        (await tx.recoveryCode.deleteMany({ where: { userId, codeHash: hashToken(code) } }))
          .count === 1;
      if (isRight) {
        await tx.twoStep.update({
          where: { userId },
          data: { lastStep: step ?? lastStep, wrongCodes: 0, blockedUntil: null },
        });
        return 'right';
      }
      if (wrongCodes >= MOST_WRONG_CODES) {
        await tx.twoStep.update({
          where: { userId },
          data: { wrongCodes: 0, blockedUntil: new Date(now.getTime() + BLOCK_MS) },
        });
      }
      return 'wrong';
    });
    // Thrown outside the transaction: an error inside would undo the counting.
    if (result !== 'right') {
      throw result === 'blocked' ? codeBlocked() : wrongCode();
    }
  }

  /** Asks a signed-in person for the password again, and for a code when they use one. */
  async identify(userId: string, password: string, code: string | undefined): Promise<User> {
    const user = await this.withPassword(userId, password);
    if (user.twoStepAt !== null) {
      await this.check(userId, code);
    }
    return user;
  }

  private async prove(userId: string, { password, code }: TwoStepProof): Promise<void> {
    const { twoStepAt } = await this.identify(userId, password, code);
    if (twoStepAt === null) {
      throw conflict('two_step_off', 'Two-step login is already off');
    }
  }

  private async withPassword(userId: string, password: string): Promise<User> {
    const user = await this.database.run({ userId }, (tx) => this.find(tx, userId));
    if (!(await verifyPassword(user.passwordHash, password))) {
      throw wrongPassword();
    }
    return user;
  }

  private async find(tx: Transaction, userId: string): Promise<User> {
    const user = await tx.user.findUnique({ where: { id: userId, disabledAt: null } });
    if (user === null) {
      throw unauthenticated();
    }
    return user;
  }

  private async replaceRecoveryCodes(tx: Transaction, userId: string): Promise<RecoveryCodes> {
    const codes = Array.from({ length: RECOVERY_CODES }, createRecoveryCode);
    await tx.recoveryCode.deleteMany({ where: { userId } });
    await tx.recoveryCode.createMany({
      data: codes.map((code) => ({ userId, codeHash: hashToken(code) })),
    });
    return { codes: codes.map(readable) };
  }
}
