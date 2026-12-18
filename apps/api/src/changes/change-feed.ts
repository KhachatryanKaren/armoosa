import { Injectable, type OnModuleDestroy } from '@nestjs/common';
import { filter, map, Subject, type Observable } from 'rxjs';

interface Change {
  readonly companyId: string;
  /** Done by a driver, and nothing that other drivers have to learn. */
  readonly byDriver: boolean;
}

/**
 * Tells open pages that something in their company has changed. Never says what, so it needs no
 * rights of its own: each page asks again and gets only what its person may see.
 * It knows only the changes of this server. With several servers it needs a shared channel: until
 * then only the board, the alerts and the drivers learn the rest, because they also ask regularly.
 */
@Injectable()
export class ChangeFeed implements OnModuleDestroy {
  private readonly changes = new Subject<Change>();

  announce(change: Change): void {
    this.changes.next(change);
  }

  of(companyId: string): Observable<void> {
    return this.changes.pipe(
      filter((change) => change.companyId === companyId),
      map(() => undefined),
    );
  }

  /** For drivers: the work of other drivers never changes their plan. */
  ofOffice(companyId: string): Observable<void> {
    return this.changes.pipe(
      filter((change) => change.companyId === companyId && !change.byDriver),
      map(() => undefined),
    );
  }

  /** Open connections would keep a stopping server alive. */
  onModuleDestroy(): void {
    this.changes.complete();
  }
}
