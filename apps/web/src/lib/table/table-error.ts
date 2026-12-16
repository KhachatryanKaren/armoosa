export type TableProblem = 'unreadable_file' | 'old_excel_file' | 'file_too_large' | 'empty_file';

/** The file of the person cannot be used. The code is translated in the texts of the import. */
export class TableError extends Error {
  override readonly name = 'TableError';

  constructor(readonly code: TableProblem) {
    super(`Table cannot be read: ${code}`);
  }
}
