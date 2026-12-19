import { z } from 'zod';
import { RefusedError, SignedOutError, UnreachableError } from '../lib/api-errors';
import {
  fastest,
  isTooOld,
  isWorthSaving,
  nextBatch,
  positionSchema,
  thinOut,
  type Position,
} from './positions';

export interface PositionPorts {
  readonly send: (path: string, body: object) => Promise<void>;
  readonly load: <T>(name: string, schema: z.ZodType<T>) => Promise<T | null>;
  readonly save: (name: string, value: unknown) => Promise<void>;
}

/**
 * Keeps the positions of one driver on the phone until the server has them.
 * It knows nothing about screens, because it also works while the app is in the background.
 */
export class PositionStore {
  private waiting: readonly Position[] = [];
  private last: Position | null = null;
  /** Of the positions that were not worth saving, so a short fast moment is not lost. */
  private top: number | null = null;
  private loading: Promise<void> | null = null;
  private sending: Promise<void> | null = null;
  private saving: Promise<void> = Promise.resolve();

  constructor(private readonly ports: PositionPorts) {}

  /** Whether one of them was worth saving. */
  async add(found: readonly Position[]): Promise<boolean> {
    await this.open();
    const before = this.last;
    for (const position of found) {
      const speed = fastest(this.top, position.speed);
      this.top = speed;
      if (isWorthSaving(this.last, position) && positionSchema.safeParse(position).success) {
        this.last = { ...position, speed };
        this.waiting = thinOut([...this.waiting, this.last]);
        this.top = null;
      }
    }
    if (this.last === before) {
      return false;
    }
    await this.keep();
    return true;
  }

  /** Sends everything that waits. Whatever cannot be sent now stays for the next time. */
  sync(): Promise<void> {
    this.sending ??= this.sendAll().finally(() => {
      this.sending = null;
    });
    return this.sending;
  }

  async isEmpty(): Promise<boolean> {
    await this.open();
    return this.waiting.length === 0;
  }

  private open(): Promise<void> {
    this.loading ??= this.ports.load('positions', z.array(positionSchema)).then((saved) => {
      this.waiting = saved ?? [];
      this.last = this.waiting.at(-1) ?? null;
    });
    return this.loading;
  }

  private async sendAll(): Promise<void> {
    await this.open();
    const fresh = this.waiting.filter((position) => !isTooOld(position, Date.now()));
    if (fresh.length < this.waiting.length) {
      this.waiting = fresh;
      await this.keep();
    }
    try {
      for (const runId of new Set(this.waiting.map((position) => position.runId))) {
        await this.sendRun(runId);
      }
    } catch (error) {
      if (!(error instanceof UnreachableError) && !(error instanceof SignedOutError)) {
        throw error;
      }
    }
  }

  private async sendRun(runId: string): Promise<void> {
    while (this.waiting.some((position) => position.runId === runId)) {
      const { ids, path, body } = nextBatch(this.waiting, runId, Date.now());
      try {
        await this.ports.send(path, body);
      } catch (error) {
        // The start of the shift can still wait on the phone, so the positions wait too.
        if (error instanceof RefusedError) {
          return;
        }
        throw error;
      }
      this.waiting = this.waiting.filter(({ id }) => !ids.has(id));
      await this.keep();
    }
  }

  /** One after another, so an older list never replaces a newer one. */
  private keep(): Promise<void> {
    this.saving = this.saving.then(() => this.ports.save('positions', this.waiting));
    return this.saving;
  }
}
