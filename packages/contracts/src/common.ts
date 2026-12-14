import { z } from 'zod';

export const idSchema = z.uuid();

/** Required one-line text. */
export const textSchema = (max = 120) => z.string().trim().min(1).max(max);

/** Optional text. An empty field is saved as "no value". */
export const optionalTextSchema = (max = 120) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((value) => (value === undefined || value === '' ? null : value));

export const emailSchema = z.string().trim().toLowerCase().max(254).pipe(z.email());

/** Every error of the API has this shape. `code` is stable, `message` is for developers. */
export const errorResponseSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    /** Field path to the problem code, for example `{ "email": "invalid_format" }`. */
    fields: z.record(z.string(), z.string()).optional(),
  }),
});
export type ErrorResponse = z.infer<typeof errorResponseSchema>;

interface FieldIssue {
  readonly path?: readonly (PropertyKey | { readonly key: PropertyKey })[] | undefined;
  readonly code?: unknown;
  readonly message: string;
}

/**
 * Turns validation issues into `{ field path: problem code }`.
 * Custom checks use their message as the code, for example `end_before_start`.
 */
export function fieldProblems(issues: readonly FieldIssue[]): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const issue of issues) {
    const path = (issue.path ?? [])
      .map((part) => String(typeof part === 'object' ? part.key : part))
      .join('.');
    const code = typeof issue.code === 'string' ? issue.code : 'custom';
    fields[path] ??= code === 'custom' ? issue.message : code;
  }
  return fields;
}
