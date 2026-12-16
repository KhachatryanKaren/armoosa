import { Injectable, type OnModuleDestroy } from '@nestjs/common';
import { filter, map, Subject, type Observable } from 'rxjs';

/**
 * Tells open pages that something in their company has changed. Never says what, so it needs no
 * rights of its own: each page asks again and gets only what its person may see.
 * It knows only the changes of this server. With several servers it needs a shared channel: until
 * then only the board and the alerts learn the rest, because they also ask regularly.
 */
@Injectable()
export class ChangeFeed implements OnModuleDestroy {
  private readonly changes = new Subject<string>();

  announce(companyId: string): void {
    this.changes.next(companyId);
  }

  of(companyId: string): Observable<void> {
    return this.changes.pipe(
      filter((changed) => changed === companyId),
      map(() => undefined),
    );
  }

  /** Open connections would keep a stopping server alive. */
  onModuleDestroy(): void {
    this.changes.complete();
  }
}
