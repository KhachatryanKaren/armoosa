import { readCsv } from './read-csv';
import { readXlsx } from './read-xlsx';
import { TableError } from './table-error';

/** A sheet as texts. Empty rows are empty lists, so an index is still the row number in Excel. */
export interface Table {
  readonly name: string;
  readonly rows: readonly (readonly string[])[];
}

const MAX_FILE_BYTES = 10 * 1024 * 1024;

const startsWith = (bytes: Uint8Array, ...signs: number[]) =>
  signs.every((sign, index) => bytes[index] === sign);

/**
 * Reads an Excel or CSV file. Nothing is sent anywhere. Dates become `YYYY-MM-DD`.
 * The content decides what kind of file it is, because names can be wrong.
 */
export async function readTable(file: File): Promise<Table[]> {
  if (file.size > MAX_FILE_BYTES) {
    throw new TableError('file_too_large');
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  // Excel files before 2007, and files with a password.
  if (startsWith(bytes, 0xd0, 0xcf, 0x11, 0xe0)) {
    throw new TableError('old_excel_file');
  }
  let tables: Table[];
  if (startsWith(bytes, 0x50, 0x4b)) {
    try {
      tables = await readXlsx(bytes);
    } catch (error) {
      throw error instanceof TableError ? error : new TableError('unreadable_file');
    }
  } else {
    // Zero bytes are never in a text, except in UTF-16.
    if (bytes.subarray(0, 1000).includes(0) && !startsWith(bytes, 0xff, 0xfe)) {
      throw new TableError('unreadable_file');
    }
    const rows = readCsv(bytes);
    tables = rows.some((row) => row.length > 0) ? [{ name: file.name, rows }] : [];
  }
  if (tables.length === 0) {
    throw new TableError('empty_file');
  }
  return tables;
}
