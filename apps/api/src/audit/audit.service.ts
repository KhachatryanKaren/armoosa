import type { AuditPage, AuditQuery } from '@armoosa/contracts';
import type { Prisma, Transaction } from '@armoosa/database';
import { Injectable } from '@nestjs/common';
import type { Device } from '../common/device.js';
import { DatabaseService } from '../database/database.service.js';

const PAGE_SIZE = 50;

export type AuditValues = Record<string, Prisma.InputJsonValue | null>;

/** The person and company an event belongs to. */
export interface AuditActor {
  readonly companyId: string;
  readonly userId: string | null;
  readonly actorName: string;
  readonly device: Device;
}

interface NewAuditEvent {
  readonly action: 'CREATE' | 'UPDATE' | 'DELETE' | 'READ';
  readonly entityType: string;
  readonly entityId: string;
  readonly before?: AuditValues;
  readonly after?: AuditValues;
  readonly reason?: string;
}

/** Keeps only the values that differ, so the history shows what was really changed. */
export function changedValues(
  before: AuditValues,
  after: AuditValues,
): { before: AuditValues; after: AuditValues } | null {
  const keys = Object.keys(after).filter(
    (key) => JSON.stringify(before[key] ?? null) !== JSON.stringify(after[key] ?? null),
  );
  const pick = (values: AuditValues) =>
    Object.fromEntries(keys.map((key) => [key, values[key] ?? null]));
  return keys.length === 0 ? null : { before: pick(before), after: pick(after) };
}

@Injectable()
export class AuditService {
  constructor(private readonly database: DatabaseService) {}

  /** Must run in the same transaction as the change: either both are saved or neither. */
  async record(tx: Transaction, actor: AuditActor, event: NewAuditEvent): Promise<void> {
    await tx.auditEvent.create({
      data: {
        companyId: actor.companyId,
        actorId: actor.userId,
        actorName: actor.actorName,
        ...actor.device,
        ...event,
      },
    });
  }

  async list(companyId: string, { cursor, action, entityType }: AuditQuery): Promise<AuditPage> {
    const rows = await this.database.run({ companyId }, (tx) =>
      tx.auditEvent.findMany({
        // Ids are time-ordered (UUID version 7), so the id is also the position in the list.
        where: { companyId, action, entityType, ...(cursor && { id: { lt: cursor } }) },
        orderBy: { id: 'desc' },
        take: PAGE_SIZE + 1,
      }),
    );
    const items = rows.slice(0, PAGE_SIZE);
    return {
      items: items.map((row) => ({
        id: row.id,
        actorName: row.actorName,
        action: row.action,
        entityType: row.entityType,
        entityId: row.entityId,
        before: row.before as AuditPage['items'][number]['before'],
        after: row.after as AuditPage['items'][number]['after'],
        reason: row.reason,
        ip: row.ip,
        userAgent: row.userAgent,
        createdAt: row.createdAt.toISOString(),
      })),
      nextCursor: rows.length > PAGE_SIZE ? (items.at(-1)?.id ?? null) : null,
    };
  }
}
