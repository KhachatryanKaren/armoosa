import { Controller, Sse, type MessageEvent } from '@nestjs/common';
import { endWith, ignoreElements, interval, map, merge, startWith, takeUntil, timer } from 'rxjs';
import type { Observable } from 'rxjs';
import { CurrentMember, RequiresDriver, RequiresOffice, type Member } from '../auth/access.js';
import { ChangeFeed } from './change-feed.js';

/** The browser connects again after this time, and its access is checked again. */
const OPEN_MS = 10 * 60_000;
/** The web server closes a connection that is silent for 30 seconds. */
const ALIVE_MS = 20_000;

/** `change` events have no content. `alive` events only keep the connection open. */
function toEvents(feed: Observable<void>): Observable<MessageEvent> {
  const changes = feed.pipe(map(() => ({ type: 'change', data: '-' })));
  const stopped = changes.pipe(ignoreElements(), endWith(undefined));
  return merge(
    changes,
    interval(ALIVE_MS).pipe(
      map(() => ({ type: 'alive', data: '-' })),
      takeUntil(stopped),
    ),
  ).pipe(startWith({ type: 'alive', data: '-', retry: 1000 }), takeUntil(timer(OPEN_MS)));
}

@Controller('companies/:companyId')
export class ChangeController {
  constructor(private readonly feed: ChangeFeed) {}

  @Sse('changes')
  @RequiresOffice()
  watch(@CurrentMember() { companyId }: Member): Observable<MessageEvent> {
    return toEvents(this.feed.of(companyId));
  }

  @Sse('driver/changes')
  @RequiresDriver()
  watchOffice(@CurrentMember() { companyId }: Member): Observable<MessageEvent> {
    return toEvents(this.feed.ofOffice(companyId));
  }
}
