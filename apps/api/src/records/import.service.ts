import {
  fieldProblems,
  recordDefinition,
  type ImportInput,
  type ImportKind,
  type ImportResult,
  type RecordKind,
} from '@armoosa/contracts';
import { isUniqueViolation, type Transaction } from '@armoosa/database';
import { Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import type { Member } from '../auth/access.js';
import { conflict } from '../common/app-error.js';
import { toAudit, toItem, toRow } from './convert.js';
import { createMany, STORAGE, tableOf, type Row } from './storage.js';

type Columns = readonly string[];
type Fields = Readonly<Record<string, unknown>>;

/** How people write a connected record in a table. The first way that fits anything decides. */
const WRITTEN_AS: Partial<Record<RecordKind, readonly Columns[]>> = {
  members: [['memberNumber'], ['firstName', 'lastName'], ['lastName', 'firstName']],
  drivers: [['employeeNumber'], ['firstName', 'lastName'], ['lastName', 'firstName']],
  vehicles: [['fleetNumber'], ['plate'], ['fleetNumber', 'plate']],
  vehicleGroups: [['name']],
  garages: [['name']],
  facilities: [['name']],
  payers: [['name'], ['payerIdentifier']],
  rateSchedules: [['name']],
  levelsOfService: [['name'], ['code']],
};

/**
 * Two records with the same values here are the same record. A key counts only when its first
 * column has a value. The problem is shown at that column.
 */
const SAME: Readonly<Record<ImportKind, readonly Columns[]>> = {
  members: [['memberNumber'], ['lastName', 'firstName', 'birthDate']],
  authorizations: [['number', 'payerId']],
  drivers: [['employeeNumber'], ['lastName', 'firstName', 'phone']],
  driverCredentials: [['type', 'driverId', 'expiresOn']],
  vehicles: [['fleetNumber'], ['plate']],
  garages: [['name']],
  facilities: [['name', 'street']],
  payers: [['name']],
};

/** `Stone, Mary` and `stone  mary` are the same text. */
const plain = (value: unknown): string =>
  (value instanceof Date
    ? value.toISOString().slice(0, 10)
    : typeof value === 'string' || typeof value === 'number'
      ? String(value)
      : ''
  )
    .toLowerCase()
    .replace(/[\s,]+/g, ' ')
    .trim();

/** For finding a record by its name: `Wheel chair`, `wheel-chair` and `Wheelchair` are the same. */
const nameKey = (value: unknown): string => plain(value).replace(/[\s_-]+/g, '');

/** `null` when the record has no value for this key. */
function keyOf(columns: Columns, record: Fields): string | null {
  const values = columns.map((column) => plain(record[column]));
  return values[0] === '' ? null : JSON.stringify(values);
}

@Injectable()
export class ImportService {
  constructor(private readonly audit: AuditService) {}

  /** Checks every row. Saves them only together, and only when no row has a problem. */
  async run(member: Member, kind: ImportKind, { rows, save }: ImportInput): Promise<ImportResult> {
    try {
      return await member.run(async (tx) => {
        const checked = await this.check(tx, member.companyId, kind, rows);
        const problems = checked.flatMap(({ problems: fields }, row) =>
          Object.keys(fields).length === 0 ? [] : [{ row, fields }],
        );
        if (!save || problems.length > 0) {
          return { saved: 0, problems };
        }
        await this.save(
          tx,
          member,
          kind,
          checked.map(({ record }) => record),
        );
        return { saved: rows.length, problems };
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw conflict('import_changed', 'Another person has just added one of these records');
      }
      throw error;
    }
  }

  private async check(
    tx: Transaction,
    companyId: string,
    kind: ImportKind,
    rows: ImportInput['rows'],
  ): Promise<{ record: Record<string, unknown>; problems: Record<string, string> }[]> {
    const connect = await this.connections(tx, companyId, kind, rows);
    const isTaken = await this.duplicates(tx, companyId, kind);
    const { input: schema } = recordDefinition(kind);
    return rows.map((row) => {
      const { record, problems } = connect(row);
      const result = schema.safeParse(record);
      if (!result.success) {
        // What is wrong with a name is more exact than what is wrong with its missing id.
        return { record, problems: { ...fieldProblems(result.error.issues), ...problems } };
      }
      return { record: result.data, problems: { ...isTaken(result.data), ...problems } };
    });
  }

  /** Puts ids in the place of names. Reads each connected kind once. */
  private async connections(
    tx: Transaction,
    companyId: string,
    kind: ImportKind,
    rows: ImportInput['rows'],
  ) {
    const known = new Map<string, ReadonlyMap<string, readonly string[]>[]>();
    for (const [field, target] of Object.entries(recordDefinition(kind).references ?? {})) {
      if (rows.some((row) => plain(row[field]) !== '')) {
        const targetKind = target as RecordKind;
        const ways = WRITTEN_AS[targetKind] ?? [];
        const records = await this.read(tx, companyId, targetKind, ways.flat());
        known.set(
          field,
          ways.map((columns) => {
            const ids = new Map<string, string[]>();
            for (const record of records) {
              const name = columns.map((column) => nameKey(record[column])).join('');
              if (name !== '') {
                ids.set(name, [...(ids.get(name) ?? []), record.id]);
              }
            }
            return ids;
          }),
        );
      }
    }
    return (row: Fields) => {
      const record: Record<string, unknown> = { ...row };
      const problems: Record<string, string> = {};
      for (const [field, ways] of known) {
        const name = nameKey(row[field]);
        if (name === '') {
          continue;
        }
        const ids = ways.map((names) => names.get(name)).find((found) => found !== undefined) ?? [];
        record[field] = ids[0] ?? null;
        if (ids.length !== 1) {
          problems[field] = ids.length === 0 ? 'name_not_found' : 'name_not_unique';
        }
      }
      return { record, problems };
    };
  }

  /** Remembers every row it is asked about, so it also finds a record that is twice in the table. */
  private async duplicates(tx: Transaction, companyId: string, kind: ImportKind) {
    const records = await this.read(tx, companyId, kind, SAME[kind].flat());
    const keys = SAME[kind].map((columns) => ({
      columns,
      saved: new Set(records.map((record) => keyOf(columns, record))),
      inTable: new Set<string>(),
    }));
    return (record: Fields): Record<string, string> => {
      const problems: Record<string, string> = {};
      for (const { columns, saved, inTable } of keys) {
        const key = keyOf(columns, record);
        const [field = ''] = columns;
        if (key === null) {
          continue;
        }
        // One reason is enough to leave a row out.
        if (Object.keys(problems).length === 0) {
          if (saved.has(key)) {
            problems[field] = 'already_saved';
          } else if (inTable.has(key)) {
            problems[field] = 'twice_in_table';
          }
        }
        inTable.add(key);
      }
      return problems;
    };
  }

  private read(
    tx: Transaction,
    companyId: string,
    kind: RecordKind,
    columns: Columns,
  ): Promise<Row[]> {
    return tableOf(tx, kind).findMany({
      where: { companyId },
      select: Object.fromEntries(['id', ...columns].map((column) => [column, true])),
    });
  }

  private async save(
    tx: Transaction,
    member: Member,
    kind: ImportKind,
    records: readonly Record<string, unknown>[],
  ): Promise<void> {
    const { companyId } = member;
    const saved = await createMany(
      tx,
      kind,
      records.map((record) => ({ companyId, ...toRow(companyId, kind, record) })),
    );
    await this.audit.recordMany(
      tx,
      member,
      saved.map((row) => ({
        action: 'CREATE',
        entityType: STORAGE[kind].entityType,
        entityId: row.id,
        after: toAudit(kind, toItem(companyId, kind, row, { withSecrets: true })),
      })),
    );
  }
}
