import type { HistoryCheck, HistoryProblem } from '@armoosa/contracts';
import type { Transaction } from '@armoosa/database';
import { Injectable, Logger } from '@nestjs/common';
import { sign } from '../common/encryption.js';
import { env } from '../config/env.js';
import { DatabaseService } from '../database/database.service.js';
import { historyChangedEmail } from '../email/email-texts.js';
import { EmailService } from '../email/email.service.js';
import { AuditService } from './audit.service.js';

const DAY_MS = 24 * 60 * 60_000;
/** A change that started before midnight has surely ended by then. */
const WAIT_MS = 10 * 60_000;
/** After a start, the first requests are more important. */
const FIRST_RUN_MS = 30_000;

interface SealedDay {
  readonly companyId: string;
  /** In UTC, because a company can change its timezone. */
  readonly day: string;
  readonly events: number;
  readonly digest: string;
  readonly previousSeal: string;
}

/** The part before `sign` must never change, or all older seals stop fitting. */
const sealOf = ({ companyId, day, events, digest, previousSeal }: SealedDay): string =>
  sign([companyId, day, events, digest, previousSeal].join('|'), 'history-seal');

const dayText = (day: Date) => day.toISOString().slice(0, 10);

/**
 * Number and fingerprint of the events of each day after `after` and before `before`.
 * The same rule: what goes into the fingerprint must never change.
 */
const readDays = (tx: Transaction, companyId: string, after: string | null, before: string) =>
  tx.$queryRaw<{ day: string; events: number; digest: string }[]>`
    SELECT
      ("created_at" AT TIME ZONE 'UTC')::date::text AS "day",
      count(*)::int AS "events",
      encode(sha256(convert_to(string_agg(
        encode(sha256(convert_to(jsonb_build_array(
          "id", "actor_id", "actor_name", "action", "entity_type", "entity_id", "before", "after",
          "reason", "ip", "user_agent", extract(epoch FROM "created_at")
        )::text, 'UTF8')), 'hex'), '' ORDER BY "id"
      ), 'UTF8')), 'hex') AS "digest"
    FROM "audit_event"
    WHERE "company_id" = ${companyId}::uuid
      AND "created_at" < ${before}::date::timestamp AT TIME ZONE 'UTC'
      AND (${after}::date IS NULL
        OR "created_at" >= (${after}::date + 1)::timestamp AT TIME ZONE 'UTC')
    GROUP BY 1
    ORDER BY 1`;

/** Seals every finished day of the change history and notices when a sealed day was changed. */
@Injectable()
export class SealService {
  private readonly logger = new Logger(SealService.name);

  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
    private readonly email: EmailService,
  ) {}

  /** Now and shortly after each midnight (UTC). Several servers may do it at the same time. */
  startDaily(): void {
    const runAfter = (delay: number) =>
      // Must not keep a stopping server alive.
      setTimeout(() => {
        void this.run().finally(() => {
          runAfter(DAY_MS - (Date.now() % DAY_MS) + WAIT_MS);
        });
      }, delay).unref();
    runAfter(FIRST_RUN_MS);
  }

  /** Never throws. A problem in one company does not stop the others. */
  async run(now = new Date()): Promise<void> {
    try {
      const companies = await this.database.run(
        {},
        (tx) => tx.$queryRaw<{ id: string }[]>`SELECT "company_ids_to_seal"() AS "id"`,
      );
      for (const { id } of companies) {
        await this.sealAndCheck(id, now).catch((error: unknown) => {
          this.logger.error(`The history of company ${id} could not be sealed`, error);
        });
      }
    } catch (error) {
      this.logger.error('The histories could not be sealed', error);
    }
  }

  /** Compares each sealed day with its events. */
  async check(tx: Transaction, companyId: string): Promise<HistoryCheck> {
    const seals = await tx.auditSeal.findMany({ where: { companyId }, orderBy: { day: 'asc' } });
    const last = seals.at(-1);
    if (last === undefined) {
      return { sealedUntil: null, events: 0, problems: [] };
    }
    const sealedUntil = dayText(last.day);
    const found = new Map(
      (await readDays(tx, companyId, null, dayText(new Date(last.day.getTime() + DAY_MS)))).map(
        ({ day, ...rest }) => [day, rest],
      ),
    );

    const problems: HistoryProblem[] = [];
    let events = 0;
    let previousSeal = '';
    for (const { day: date, events: sealedEvents, seal } of seals) {
      const day = dayText(date);
      const now = found.get(day) ?? { events: 0, digest: '' };
      found.delete(day);
      events += now.events;
      if (
        now.events !== sealedEvents ||
        sealOf({ companyId, day, ...now, previousSeal }) !== seal
      ) {
        problems.push({ day, sealedEvents, foundEvents: now.events });
      }
      previousSeal = seal;
    }
    // Finished days are always sealed in order, so a day without a seal was added or lost it.
    for (const [day, now] of found) {
      events += now.events;
      problems.push({ day, sealedEvents: null, foundEvents: now.events });
    }
    problems.sort((a, b) => a.day.localeCompare(b.day));
    return { sealedUntil, events, problems };
  }

  private async sealAndCheck(companyId: string, now: Date): Promise<void> {
    const warning = await this.database.run({ companyId }, async (tx) => {
      // Two servers seal one after the other, and the second one finds nothing to do.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${companyId}, 0))`;
      await this.sealNewDays(tx, companyId, dayText(new Date(now.getTime() - WAIT_MS)));
      const { problems } = await this.check(tx, companyId);
      return this.reportNew(tx, companyId, problems);
    });
    if (warning === null) {
      return;
    }
    this.logger.error(
      `The history of company ${companyId} was changed. Days: ${warning.days.join(', ')}`,
    );
    for (const owner of warning.owners) {
      await this.email.send(
        owner,
        historyChangedEmail(
          warning.companyName,
          warning.days,
          `${env.WEB_URL}/${warning.slug}/audit`,
        ),
      );
    }
  }

  /** Only days after the last sealed one: an event added to an older day must stay unsealed. */
  private async sealNewDays(tx: Transaction, companyId: string, today: string): Promise<void> {
    const last = await tx.auditSeal.findFirst({ where: { companyId }, orderBy: { day: 'desc' } });
    let previousSeal = last?.seal ?? '';
    const days = await readDays(tx, companyId, last === null ? null : dayText(last.day), today);
    const seals = days.map(({ day, events, digest }) => {
      previousSeal = sealOf({ companyId, day, events, digest, previousSeal });
      return { companyId, day: new Date(day), events, seal: previousSeal };
    });
    if (seals.length > 0) {
      await tx.auditSeal.createMany({ data: seals });
      // A copy outside the database: without it, deleting all seals there would leave no trace.
      for (const { day, events, seal } of seals) {
        this.logger.log(`Sealed company ${companyId}, ${dayText(day)}, ${events} events: ${seal}`);
      }
    }
  }

  /** Writes each wrong day into the history once, so the owners get one warning about it. */
  private async reportNew(tx: Transaction, companyId: string, problems: readonly HistoryProblem[]) {
    if (problems.length === 0) {
      return null;
    }
    const entityType = 'history_seal';
    const reported = await tx.auditEvent.findMany({
      where: { companyId, entityType, entityId: { in: problems.map(({ day }) => day) } },
      select: { entityId: true },
    });
    const known = new Set(reported.map(({ entityId }) => entityId));
    const fresh = problems.filter(({ day }) => !known.has(day));
    if (fresh.length === 0) {
      return null;
    }
    await this.audit.recordMany(
      tx,
      {
        companyId,
        userId: null,
        actorName: 'Armoosa',
        device: { ip: null, userAgent: null },
      },
      fresh.map(({ day, sealedEvents, foundEvents }) => ({
        action: 'UPDATE',
        entityType,
        entityId: day,
        before: { day, events: sealedEvents },
        after: { day, events: foundEvents },
        reason: `The events of ${day} (UTC) do not fit their seal`,
      })),
    );
    const company = await tx.company.findUniqueOrThrow({
      where: { id: companyId },
      include: {
        memberships: {
          where: { role: 'OWNER', user: { disabledAt: null } },
          include: { user: true },
        },
      },
    });
    return {
      companyName: company.name,
      slug: company.slug,
      days: fresh.map(({ day }) => day),
      owners: company.memberships.map(({ user }) => user.email),
    };
  }
}
