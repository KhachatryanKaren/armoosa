import {
  recordDefinition,
  RETIRED_STATUSES,
  retiredStatusOf,
  type OpenedRecord,
  type RecordItem,
  type RecordKind,
  type RecordOptions,
  type RecordPage,
  type RecordQuery,
} from '@armoosa/contracts';
import {
  isMissingRow,
  isReferenceViolation,
  isUniqueViolation,
  together,
  type Prisma,
  type Transaction,
} from '@armoosa/database';
import { toLocal } from '@armoosa/domain';
import { Injectable } from '@nestjs/common';
import { AuditService, changedValues } from '../audit/audit.service.js';
import type { Member } from '../auth/access.js';
import { conflict, invalid, notFound } from '../common/app-error.js';
import { toAudit, toItem, toRow } from './convert.js';
import { labelOf, STORAGE, tableOf, type Row } from './storage.js';

const PAGE_SIZE = 50;
const OPTION_COUNT = 50;

/** Every word must be found in at least one of the searched columns. */
function searchFilter(kind: RecordKind, search: string | undefined): object {
  const words = search?.split(/\s+/).filter((word) => word !== '') ?? [];
  return {
    AND: words.map((word) => ({
      OR: STORAGE[kind].search.map((path) => {
        const match = { contains: word, mode: 'insensitive' };
        const [column, inner] = path.split('.') as [string, string | undefined];
        return { [column]: inner === undefined ? match : { [inner]: match } };
      }),
    })),
  };
}

const memberFilter = (kind: RecordKind, memberId: string | undefined) =>
  memberId !== undefined && 'memberId' in recordDefinition(kind).input.shape ? { memberId } : {};

const scheduleFilter = (kind: RecordKind, scheduleId: RecordQuery['runScheduleId']) =>
  scheduleId !== undefined && kind === 'runs'
    ? { runScheduleId: scheduleId === 'NONE' ? null : scheduleId }
    : {};

async function todayOf(tx: Transaction, companyId: string): Promise<Date> {
  const { timezone } = await tx.companySettings.findUniqueOrThrow({ where: { companyId } });
  return new Date(toLocal(new Date(), timezone).day);
}

type ListQuery = Pick<RecordQuery, 'search' | 'status' | 'memberId' | 'runScheduleId' | 'period'>;

/** Which rows a list shows, also those that are no longer used. */
export async function listFilter(
  tx: Transaction,
  companyId: string,
  kind: RecordKind,
  { search, status, memberId, runScheduleId, period }: ListQuery,
): Promise<{ companyId: string }> {
  const { day } = STORAGE[kind];
  const hasStatus = 'status' in recordDefinition(kind).input.shape;
  return {
    companyId,
    ...searchFilter(kind, search),
    ...(status !== undefined && hasStatus && { status }),
    ...memberFilter(kind, memberId),
    ...scheduleFilter(kind, runScheduleId),
    ...(day !== undefined &&
      period === 'UPCOMING' && { [day]: { gte: await todayOf(tx, companyId) } }),
  };
}

const IN_USE = { status: { notIn: [...RETIRED_STATUSES] } };
const NOT_IN_USE = { status: { in: [...RETIRED_STATUSES] } };

@Injectable()
export class RecordService {
  constructor(private readonly audit: AuditService) {}

  list(member: Member, kind: RecordKind, query: RecordQuery): Promise<RecordPage> {
    const { companyId } = member;
    const { status, retired, period, page } = query;
    const storage = STORAGE[kind];
    const { day } = storage;

    return member.run(async (tx) => {
      const isUpcoming = day !== undefined && period === 'UPCOMING';
      const hides =
        retired === 'HIDE' && status === undefined && retiredStatusOf(kind) !== undefined;
      const all = await listFilter(tx, companyId, kind, query);
      const where = hides ? { ...all, ...IN_USE } : all;
      const orderBy = isUpcoming
        ? [{ [day]: 'asc' }, ...storage.orderBy.slice(1)]
        : storage.orderBy;
      const [total, hidden, rows] = await together(
        () => tableOf(tx, kind).count({ where }),
        async () => (hides ? tableOf(tx, kind).count({ where: { ...all, ...NOT_IN_USE } }) : 0),
        () =>
          tableOf(tx, kind).findMany({
            where,
            // The id makes the order complete, so no row is skipped between pages.
            orderBy: [...orderBy, { id: 'asc' }],
            skip: (page - 1) * PAGE_SIZE,
            take: PAGE_SIZE,
          }),
      );
      if (storage.logReads === true && rows.length > 0) {
        await this.audit.record(tx, member, {
          action: 'READ',
          entityType: storage.entityType,
          entityId: 'list',
          after: { count: rows.length, page },
        });
      }
      const [counted, names] = await together(
        async () => storage.count?.(tx, companyId, rows),
        () => this.names(tx, companyId, kind, rows),
      );
      return {
        items: rows.map((row) => ({
          ...toItem(companyId, kind, row, { withSecrets: false }),
          ...counted?.get(row.id),
        })),
        total,
        pageSize: PAGE_SIZE,
        hidden,
        names,
      };
    });
  }

  /** A short list for choosing a record in a form. */
  options(
    { companyId, run }: Member,
    kind: RecordKind,
    { search, memberId, withRetired }: RecordQuery,
  ): Promise<RecordOptions> {
    return run(async (tx) => {
      const rows = await tableOf(tx, kind).findMany({
        where: {
          companyId,
          ...searchFilter(kind, search),
          ...memberFilter(kind, memberId),
          ...(!withRetired && retiredStatusOf(kind) !== undefined && IN_USE),
        },
        orderBy: STORAGE[kind].orderBy,
        take: OPTION_COUNT,
      });
      return rows.map((row) => ({ id: row.id, name: labelOf(kind, row) }));
    });
  }

  open(member: Member, kind: RecordKind, id: string): Promise<OpenedRecord> {
    const { companyId } = member;
    const storage = STORAGE[kind];
    return member.run(async (tx) => {
      const row = await this.find(tx, companyId, kind, id);
      if (storage.logReads === true) {
        await this.audit.record(tx, member, {
          action: 'READ',
          entityType: storage.entityType,
          entityId: id,
        });
      }
      return {
        item: toItem(companyId, kind, row, { withSecrets: true }),
        names: await this.names(tx, companyId, kind, [row]),
        version: row.updatedAt.toISOString(),
      };
    });
  }

  create(member: Member, kind: RecordKind, input: Record<string, unknown>): Promise<RecordItem> {
    const { companyId } = member;
    return this.saving(kind, () =>
      member.run(async (tx) => {
        const row = await tableOf(tx, kind).create({
          data: { companyId, ...toRow(companyId, kind, input) },
        });
        const item = toItem(companyId, kind, row, { withSecrets: true });
        await this.audit.record(tx, member, {
          action: 'CREATE',
          entityType: STORAGE[kind].entityType,
          entityId: row.id,
          after: toAudit(kind, item),
        });
        return item;
      }),
    );
  }

  update(
    member: Member,
    kind: RecordKind,
    id: string,
    input: Record<string, unknown>,
    version?: string,
  ): Promise<RecordItem> {
    const { companyId } = member;
    return this.saving(kind, () =>
      member.run(async (tx) => {
        const before = toItem(companyId, kind, await this.find(tx, companyId, kind, id), {
          withSecrets: true,
        });
        const row = await tableOf(tx, kind).update({
          where: { id, companyId, ...(version !== undefined && { updatedAt: new Date(version) }) },
          data: toRow(companyId, kind, input),
        });
        const after = toItem(companyId, kind, row, { withSecrets: true });

        // Compared before hiding, so a changed medical note is still recorded as changed.
        const changes = changedValues(before, after);
        if (changes !== null) {
          const hide = (values: AuditInput) => toAudit(kind, { ...values, id });
          await this.audit.record(tx, member, {
            action: 'UPDATE',
            entityType: STORAGE[kind].entityType,
            entityId: id,
            before: hide(changes.before),
            after: hide(changes.after),
          });
        }
        return after;
      }),
    );
  }

  async remove(member: Member, kind: RecordKind, id: string): Promise<void> {
    const { companyId } = member;
    try {
      await member.run(async (tx) => {
        const row = await this.find(tx, companyId, kind, id);
        const item = toItem(companyId, kind, row, { withSecrets: true });
        await tableOf(tx, kind).delete({ where: { id, companyId } });
        await this.audit.record(tx, member, {
          action: 'DELETE',
          entityType: STORAGE[kind].entityType,
          entityId: id,
          before: toAudit(kind, item),
        });
      });
    } catch (error) {
      if (isReferenceViolation(error)) {
        throw conflict('in_use', 'Other records use this one. Make it inactive instead.');
      }
      throw error;
    }
  }

  private async find(
    tx: Transaction,
    companyId: string,
    kind: RecordKind,
    id: string,
  ): Promise<Row> {
    const row = await tableOf(tx, kind).findFirst({ where: { id, companyId } });
    if (row === null) {
      throw notFound();
    }
    return row;
  }

  /** Readable names for everything the rows point to, with one query per kind. */
  private async names(
    tx: Transaction,
    companyId: string,
    kind: RecordKind,
    rows: readonly Row[],
  ): Promise<Record<string, string>> {
    const references = Object.entries(recordDefinition(kind).references ?? {});
    const found = await together(
      ...references.map(([field, target]) => async () => {
        const targetKind = target as RecordKind;
        const ids = rows.map((row) => row[field]).filter((id) => typeof id === 'string');
        if (ids.length === 0) {
          return [];
        }
        const targets = await tableOf(tx, targetKind).findMany({
          where: { companyId, id: { in: [...new Set(ids)] } },
        });
        return targets.map((row) => [row.id, labelOf(targetKind, row)] as const);
      }),
    );
    return Object.fromEntries(found.flat());
  }

  private async saving<T>(kind: RecordKind, save: () => Promise<T>): Promise<T> {
    try {
      return await save();
    } catch (error) {
      if (isMissingRow(error)) {
        throw conflict('edited_meanwhile', 'Another person has changed this record');
      }
      if (isUniqueViolation(error)) {
        const unique = STORAGE[kind].unique ?? [];
        const text = describeViolation(error);
        const field = unique.find((name) => text.includes(snakeCase(name))) ?? unique[0] ?? '';
        throw conflict('already_exists', 'This value is already used', { [field]: 'taken' });
      }
      if (isReferenceViolation(error)) {
        const references = Object.keys(recordDefinition(kind).references ?? {});
        const text = describeViolation(error);
        const field = references.find((name) => text.includes(snakeCase(name)));
        if (field === undefined) {
          // For example the day of a run that already has trips.
          throw conflict('used_elsewhere', 'Other records depend on this value');
        }
        throw invalid({ [field]: 'unknown_reference' });
      }
      throw error;
    }
  }
}

type AuditInput = Record<string, Prisma.InputJsonValue | null>;

const snakeCase = (name: string) => name.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);

/** The database names the constraint or its columns. It is used only to find the form field. */
function describeViolation(error: unknown): string {
  return error instanceof Error && 'meta' in error
    ? JSON.stringify(error.meta).replace(/company_id/g, '')
    : '';
}
