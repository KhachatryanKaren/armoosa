import {
  Injectable,
  SetMetadata,
  type CallHandler,
  type ExecutionContext,
  type NestInterceptor,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { tap, type Observable } from 'rxjs';
import type { CheckedRequest } from '../auth/access.js';
import { ChangeFeed } from './change-feed.js';

const QUIET = 'changes:quiet';
const FOR_DRIVERS = 'changes:for-drivers';

/** For writes that come too often to refresh every open page. */
export const QuietChange = () => SetMetadata(QUIET, true);

/** For writes of a driver that other drivers have to learn. */
export const ChangeForDrivers = () => SetMetadata(FOR_DRIVERS, true);

/** Announces every successful write inside a company, after it is saved. */
@Injectable()
export class ChangeInterceptor implements NestInterceptor {
  constructor(
    private readonly reflector: Reflector,
    private readonly feed: ChangeFeed,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const { method, member } = context.switchToHttp().getRequest<CheckedRequest>();
    if (
      method === 'GET' ||
      member === undefined ||
      this.reflector.get<boolean | undefined>(QUIET, context.getHandler()) === true
    ) {
      return next.handle();
    }
    const forDrivers = this.reflector.get<boolean | undefined>(FOR_DRIVERS, context.getHandler());
    const change = {
      companyId: member.companyId,
      byDriver: member.role === 'DRIVER' && forDrivers !== true,
    };
    return next.handle().pipe(tap({ complete: () => this.feed.announce(change) }));
  }
}
