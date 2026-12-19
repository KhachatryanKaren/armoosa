import { z } from 'zod';
import type { RecordKind } from './index.js';

/** Kinds that a new company usually has in a table already. */
export const IMPORT_KINDS = [
  'members',
  'authorizations',
  'drivers',
  'driverCredentials',
  'vehicles',
  'garages',
  'facilities',
  'payers',
] as const satisfies readonly RecordKind[];
export type ImportKind = (typeof IMPORT_KINDS)[number];

export const isImportKind = (kind: RecordKind): kind is ImportKind =>
  (IMPORT_KINDS as readonly RecordKind[]).includes(kind);

export const MAX_IMPORT_ROWS = 2000;
/** Enough for the most rows with long notes. */
export const MAX_IMPORT_BYTES = 4 * 1024 * 1024;

/**
 * Rows have the fields of the kind. A connected record is written as its name, because a table has
 * no ids. Wrong values are allowed here: the answer names them, row by row.
 */
export const importSchema = z.object({
  rows: z
    .array(z.record(z.string().max(60), z.json()))
    .min(1)
    .max(MAX_IMPORT_ROWS),
  /** `false` only checks. */
  save: z.boolean(),
});
export type ImportInput = z.infer<typeof importSchema>;

export const importResultSchema = z.object({
  /** Zero after a check, or when there is a problem. Either every row is saved or none. */
  saved: z.int(),
  problems: z.array(
    z.object({
      /** Position in the sent rows, from zero. */
      row: z.int(),
      /** Problem codes by field. */
      fields: z.record(z.string(), z.string()),
    }),
  ),
});
export type ImportResult = z.infer<typeof importResultSchema>;
