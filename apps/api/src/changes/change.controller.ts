import { Controller, Sse, type MessageEvent } from '@nestjs/common';
import { endWith, ignoreElements, interval, map, merge, startWith, takeUntil, timer } from 'rxjs';
import type { Observable } from 'rxjs';
import { CurrentMember, RequiresOffice, type Member } from '../auth/access.js';
import { ChangeFeed } from './change-feed.js';

/** The browser connects again after this time, and its access is checked again. */
const OPEN_MS = 10 * 60_000;
/** The web server closes a connection that is silent for 30 seconds. */
const ALIVE_MS = 20_000;

@Controller('companies/:companyId/changes')
export class ChangeController {
  constructor(private readonly feed: ChangeFeed) {}

  /** `change` events have no content. `alive` events only keep the connection open. */
  @Sse()
  @RequiresOffice()
  watch(@CurrentMember() { companyId }: Member): Observable<MessageEvent> {
    const changes = this.feed.of(companyId).pipe(map(() => ({ type: 'change', data: '-' })));
    const stopped = changes.pipe(ignoreElements(), endWith(undefined));
    return merge(
      changes,
      interval(ALIVE_MS).pipe(
        map(() => ({ type: 'alive', data: '-' })),
        takeUntil(stopped),
      ),
    ).pipe(startWith({ type: 'alive', data: '-', retry: 1000 }), takeUntil(timer(OPEN_MS)));
  }
}
