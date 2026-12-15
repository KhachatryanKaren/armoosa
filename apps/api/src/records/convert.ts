import { recordDefinition, type RecordItem, type RecordKind } from '@armoosa/contracts';
import { Prisma } from '@armoosa/database';
import type { AuditValues } from '../audit/audit.service.js';
import { decrypt, encrypt } from '../common/encryption.js';
import type { Row } from './storage.js';

const HIDDEN = '[protected]';
const OTHER_DATE_FIELDS = new Set(['serviceDate', 'birthDate', 'validFrom', 'validTo']);

/** Calendar days are named like `expiresOn`. The database driver needs them as `Date`. */
const isDateField = (name: string) => /[a-z]On$/.test(name) || OTHER_DATE_FIELDS.has(name);

const fieldsOf = (kind: RecordKind) => Object.keys(recordDefinition(kind).input.shape);
const isSecret = (kind: RecordKind, field: string) =>
  recordDefinition(kind).secret?.includes(field) === true;

export function toRow(
  companyId: string,
  kind: RecordKind,
  input: Record<string, unknown>,
): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(input).map(([field, value]) => {
      if (typeof value !== 'string') {
        return [field, value];
      }
      if (isSecret(kind, field)) {
        return [field, encrypt(value, `${companyId}:${kind}:${field}`)];
      }
      return [field, isDateField(field) ? new Date(value) : value];
    }),
  );
}

/** Keeps only the known fields of the kind. Secret fields are added when `withSecrets` is set. */
export function toItem(
  companyId: string,
  kind: RecordKind,
  row: Row,
  { withSecrets }: { withSecrets: boolean },
): RecordItem {
  const item: RecordItem = { id: row.id };
  for (const field of fieldsOf(kind)) {
    const value = row[field];
    if (isSecret(kind, field)) {
      if (withSecrets) {
        item[field] =
          typeof value === 'string' ? decrypt(value, `${companyId}:${kind}:${field}`) : null;
      }
    } else if (value instanceof Date) {
      item[field] = value.toISOString().slice(0, 10);
    } else if (value instanceof Prisma.Decimal) {
      item[field] = value.toFixed();
    } else {
      item[field] = (value ?? null) as RecordItem[string];
    }
  }
  return item;
}

/** The history shows that a secret field has a value, but never the value. */
export function toAudit(kind: RecordKind, item: RecordItem): AuditValues {
  return Object.fromEntries(
    Object.entries(item)
      .filter(([field]) => field !== 'id')
      .map(([field, value]) => [
        field,
        isSecret(kind, field) && value !== null ? HIDDEN : (value as AuditValues[string]),
      ]),
  );
}
