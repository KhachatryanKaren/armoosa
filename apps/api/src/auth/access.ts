import type { Transaction } from '@armoosa/database';
import type { AccessHolder, Permission } from '@armoosa/domain';
import { createParamDecorator, SetMetadata, type ExecutionContext } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import type { AuditActor } from '../audit/audit.service.js';
import type { AccessClaims } from './tokens.js';

export const PUBLIC = 'access:public';
export const REQUIRED = 'access:required';

/** Works without signing in. */
export const Public = () => SetMetadata(PUBLIC, true);

/** Passwords, codes and invitation links can be guessed only a few times per minute. */
export const GuessLimit = () => Throttle({ default: { limit: 10, ttl: 60_000 } });

/** The permission needed inside the company of the address. With several, any one is enough. */
export const Requires = (...permissions: readonly [Permission, ...Permission[]]) =>
  SetMetadata(REQUIRED, permissions);

export const ANY_OFFICE_ROLE = 'office';
/** Open to everybody in the company except drivers. The route checks each part itself. */
export const RequiresOffice = () => SetMetadata(REQUIRED, ANY_OFFICE_ROLE);

export const DRIVER_APP = 'driver-app';
/** Only for people with the role DRIVER who are connected to a driver record. */
export const RequiresDriver = () => SetMetadata(REQUIRED, DRIVER_APP);

/** The signed-in person inside one company, already checked by the access guard. */
export interface Member extends AccessHolder, AuditActor {
  readonly membershipId: string;
  readonly userId: string;
  readonly driverId: string | null;
  /** One transaction limited to this company. */
  readonly run: <T>(work: (tx: Transaction) => Promise<T>) => Promise<T>;
}

export interface CheckedRequest extends Request {
  claims?: AccessClaims;
  member?: Member;
}

function required<T>(value: T | undefined, name: string): T {
  if (value === undefined) {
    throw new Error(`${name} is used on a route where the access guard does not set it`);
  }
  return value;
}

export const CurrentClaims = createParamDecorator((_: unknown, context: ExecutionContext) =>
  required(context.switchToHttp().getRequest<CheckedRequest>().claims, 'CurrentClaims'),
);

/** The driver record of the signed-in person. Use with `RequiresDriver`. */
export const CurrentDriver = createParamDecorator((_: unknown, context: ExecutionContext) =>
  required(
    context.switchToHttp().getRequest<CheckedRequest>().member?.driverId ?? undefined,
    'CurrentDriver',
  ),
);

export const CurrentMember = createParamDecorator((_: unknown, context: ExecutionContext) =>
  required(context.switchToHttp().getRequest<CheckedRequest>().member, 'CurrentMember'),
);
