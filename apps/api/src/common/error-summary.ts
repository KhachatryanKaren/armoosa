export interface ErrorSummary {
  readonly type: string;
  readonly code: string | null;
  /** Where in the code it happened. The first line is the nearest. */
  readonly place: readonly string[];
}

const PLACES = 8;

/** Never the message: messages of the database can repeat saved values, also about patients. */
export function summarize(error: unknown): ErrorSummary {
  if (!(error instanceof Error)) {
    return { type: 'unknown', code: null, place: [] };
  }
  const lines = error.stack?.match(/^\s+at .*$/gm) ?? [];
  return {
    type: error.name,
    code: 'code' in error ? String(error.code) : null,
    place: lines.slice(0, PLACES).map((line) => line.trim()),
  };
}

export const summaryText = ({ type, code, place }: ErrorSummary): string =>
  [`${type} (${code ?? '-'})`, ...place].join('\n  ');
