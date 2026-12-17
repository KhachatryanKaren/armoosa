import { idSchema } from '@armoosa/contracts';
import { together } from '@armoosa/database';
import { can, isPermission, type Permission } from '@armoosa/domain';
import { HttpStatus, Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AppError, forbidden, notFound, unauthenticated } from '../common/app-error.js';
import { deviceOf } from '../common/device.js';
import { env } from '../config/env.js';
import { DatabaseService } from '../database/database.service.js';
import {
  ANY_OFFICE_ROLE,
  DRIVER_APP,
  PUBLIC,
  REQUIRED,
  type CheckedRequest,
  type Member,
} from './access.js';
import { ACCESS_COOKIE, readCookie } from './cookies.js';
import { verifyAccessToken, type AccessClaims } from './tokens.js';

const READ_ONLY_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/** Runs on every request. A route is closed unless it says who may use it. */
@Injectable()
export class AccessGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly database: DatabaseService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<CheckedRequest>();
    const targets = [context.getHandler(), context.getClass()];

    // Browsers always name the calling site on writes, so another site cannot use our cookies.
    const origin = request.get('origin');
    if (!READ_ONLY_METHODS.has(request.method) && origin !== undefined && origin !== env.WEB_URL) {
      throw forbidden('Requests from this site are not allowed');
    }

    if (this.reflector.getAllAndOverride<boolean | undefined>(PUBLIC, targets) === true) {
      return true;
    }

    // The driver app has no cookies and names its token in a header.
    const token =
      /^Bearer (\S+)$/.exec(request.get('authorization') ?? '')?.[1] ??
      readCookie(request, ACCESS_COOKIE);
    const claims = token === undefined ? null : await verifyAccessToken(token);
    if (claims === null) {
      throw unauthenticated();
    }
    request.claims = claims;

    const { companyId } = request.params;
    if (companyId === undefined) {
      return true;
    }

    const needed = this.reflector.getAllAndOverride<
      readonly Permission[] | typeof ANY_OFFICE_ROLE | typeof DRIVER_APP | undefined
    >(REQUIRED, targets);
    const member = await this.loadMember(request, claims, companyId);
    if (needed === DRIVER_APP) {
      if (member.role !== 'DRIVER') {
        throw forbidden('The driver app is only for drivers');
      }
      if (member.driverId === null) {
        throw new AppError(
          HttpStatus.FORBIDDEN,
          'driver_not_connected',
          'The office has not chosen the driver record of this person yet',
        );
      }
      request.member = member;
      return true;
    }
    const allowed =
      needed === ANY_OFFICE_ROLE
        ? member.role !== 'DRIVER'
        : needed !== undefined && needed.some((permission) => can(member, permission));
    if (!allowed) {
      throw forbidden();
    }
    request.member = member;
    return true;
  }

  /** Read on every request, so a removed person or changed access works immediately. */
  private async loadMember(
    request: CheckedRequest,
    { userId, sessionId }: AccessClaims,
    companyId: unknown,
  ): Promise<Member> {
    const id = idSchema.safeParse(companyId);
    if (!id.success) {
      throw notFound();
    }

    const [user, membership, settings] = await this.database.run({ userId }, (tx) =>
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
          tx.membership.findFirst({
            where: { userId, companyId: id.data, company: { status: 'ACTIVE' } },
          }),
        () => tx.companySettings.findUnique({ where: { companyId: id.data } }),
      ),
    );
    if (user === null) {
      throw unauthenticated();
    }
    if (membership === null) {
      throw notFound();
    }
    if (
      settings?.twoStepRequired === true &&
      membership.role !== 'DRIVER' &&
      user.twoStepAt === null
    ) {
      throw new AppError(
        HttpStatus.FORBIDDEN,
        'two_step_needed',
        'This company asks for two-step login. Turn it on first',
      );
    }

    return {
      membershipId: membership.id,
      companyId: membership.companyId,
      userId,
      driverId: membership.driverId,
      actorName: `${user.firstName} ${user.lastName}`,
      device: deviceOf(request),
      role: membership.role,
      permissions: membership.permissions.filter(isPermission),
      run: (work) => this.database.run({ companyId: membership.companyId, userId }, work),
    };
  }
}
