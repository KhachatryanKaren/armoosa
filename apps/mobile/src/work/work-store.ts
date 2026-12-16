import { driverWorkSchema, type DriverWork } from '@armoosa/contracts';
import { z } from 'zod';
import { RefusedError, SignedOutError, UnreachableError } from '../lib/api-errors';
import {
  actionSchema,
  refusalSchema,
  refuse,
  toRequest,
  withActions,
  type Action,
  type Refusal,
} from './actions';
import { planChanges, runsOfToday, type PlanChange } from './plan-changes';

export interface WorkPorts {
  readonly fetchWork: () => Promise<DriverWork>;
  readonly send: (path: string, body: object) => Promise<void>;
  readonly load: <T>(name: string, schema: z.ZodType<T>) => Promise<T | null>;
  readonly save: (name: string, value: unknown) => Promise<void>;
  readonly onSignedOut: () => void;
}

export interface WorkSnapshot {
  readonly isReady: boolean;
  /** With everything the driver did, also what is not sent yet. */
  readonly work: DriverWork | null;
  readonly waiting: number;
  readonly refusals: readonly Refusal[];
  /** What the office changed since the driver confirmed the plan. */
  readonly changes: readonly PlanChange[];
  readonly isOffline: boolean;
  /** Why the server does not give the work, for example `driver_not_connected`. */
  readonly problem: string | null;
}

/**
 * Keeps the work of the driver on the phone and sends every action in order.
 * An action is removed only after the server has answered, so nothing is lost without internet.
 */
export class WorkStore {
  private base: DriverWork | null = null;
  /** The plan that the driver knows. */
  private seen: DriverWork | null = null;
  private actions: readonly Action[] = [];
  private refusals: readonly Refusal[] = [];
  private isReady = false;
  private isOffline = false;
  private problem: string | null = null;
  private running: Promise<void> | null = null;
  private runAgain = false;
  private saving: Promise<void> = Promise.resolve();
  private snapshot: WorkSnapshot;
  private readonly listeners = new Set<() => void>();

  constructor(private readonly ports: WorkPorts) {
    this.snapshot = this.toSnapshot();
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  readonly getSnapshot = (): WorkSnapshot => this.snapshot;

  /** Reads what is saved on the phone. Nothing can be added before. */
  async open(): Promise<void> {
    this.base = await this.ports.load('work', driverWorkSchema);
    this.seen = (await this.ports.load('seen', driverWorkSchema)) ?? this.base;
    this.actions = (await this.ports.load('actions', z.array(actionSchema))) ?? [];
    this.refusals = (await this.ports.load('refusals', z.array(refusalSchema))) ?? [];
    this.isReady = true;
    this.changed();
    await this.sync();
  }

  add(action: Action): void {
    this.actions = [...this.actions, action];
    this.changed('actions');
    void this.sync();
  }

  dismiss(actionId: string): void {
    this.refusals = this.refusals.filter(({ action }) => action.id !== actionId);
    this.changed('refusals');
  }

  /** The driver has read what the office changed. */
  confirmPlan(): void {
    this.seen = this.base;
    this.changed('seen');
    void this.sync();
  }

  /** Waits until everything is on the disk. */
  saved(): Promise<void> {
    return this.saving;
  }

  sync(): Promise<void> {
    if (!this.isReady) {
      return Promise.resolve();
    }
    if (this.running !== null) {
      this.runAgain = true;
      return this.running;
    }
    this.running = this.run().finally(() => {
      this.running = null;
    });
    return this.running;
  }

  private async run(): Promise<void> {
    try {
      do {
        this.runAgain = false;
        await this.sendActions();
        this.base = await this.ports.fetchWork();
        this.problem = null;
        this.isOffline = false;
        // Also the first plan, and changes that need no notice. Otherwise they would come up later.
        if (this.seen === null || planChanges(this.seen, this.base).length === 0) {
          this.seen = this.base;
        }
        this.changed('work', 'seen');
        await this.reportReading();
      } while (this.runAgain || this.actions.length > 0);
    } catch (error) {
      if (error instanceof SignedOutError) {
        this.ports.onSignedOut();
        return;
      }
      this.isOffline = !(error instanceof RefusedError);
      this.problem = error instanceof RefusedError ? error.code : null;
      this.changed();
      if (!(error instanceof RefusedError) && !(error instanceof UnreachableError)) {
        throw error;
      }
    }
  }

  /** The office sees who has read the plan. Compared with its answer, so nothing has to be saved. */
  private async reportReading(): Promise<void> {
    for (const { id, version, readVersion } of this.base ? runsOfToday(this.base) : []) {
      const isRead = this.seen?.runs.some((run) => run.id === id && run.version === version);
      if (isRead === true && version !== readVersion) {
        try {
          await this.ports.send(`driver/runs/${id}/read`, { version });
        } catch (error) {
          // The office may have just given the run to another driver.
          if (!(error instanceof RefusedError)) {
            throw error;
          }
        }
      }
    }
  }

  private async sendActions(): Promise<void> {
    for (let action = this.actions[0]; action !== undefined; action = this.actions[0]) {
      const { path, body } = toRequest(action, Date.now());
      try {
        await this.ports.send(path, body);
        // Moves from "waiting" to "known", so the screen does not jump back for a moment.
        this.base = this.base && withActions(this.base, [action]);
        this.actions = this.actions.slice(1);
      } catch (error) {
        if (!(error instanceof RefusedError)) {
          throw error;
        }
        const { waiting, refusals } = refuse(this.actions, action, error.code);
        this.actions = waiting;
        this.refusals = [...this.refusals, ...refusals];
      }
      this.changed('work', 'actions', 'refusals');
    }
  }

  private changed(...names: ('work' | 'seen' | 'actions' | 'refusals')[]): void {
    this.snapshot = this.toSnapshot();
    const values = {
      work: this.base,
      seen: this.seen,
      actions: this.actions,
      refusals: this.refusals,
    };
    // One after another, so an older value never replaces a newer one.
    this.saving = this.saving.then(async () => {
      for (const name of names) {
        await this.ports.save(name, values[name]);
      }
    });
    this.listeners.forEach((listener) => listener());
  }

  private toSnapshot(): WorkSnapshot {
    return {
      isReady: this.isReady,
      work: this.base && withActions(this.base, this.actions),
      waiting: this.actions.length,
      refusals: this.refusals,
      changes: this.base && this.seen ? planChanges(this.seen, this.base) : [],
      isOffline: this.isOffline,
      problem: this.problem,
    };
  }
}
