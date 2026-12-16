import { z } from 'zod';

/**
 * A page of the website that stopped working. Only where it happened, in signs that the code uses:
 * the text of an error can repeat what a person has typed or opened.
 */
export const errorReportSchema = z.object({
  type: z.string().regex(/^[\w$.]{1,60}$/),
  code: z
    .string()
    .regex(/^[\w-]{1,60}$/)
    .nullable(),
  /** For example `at save (/_next/static/chunks/a1.js:1:200)`. The first line is the nearest. */
  place: z
    .array(
      z
        .string()
        .max(300)
        .regex(/^at [\w$.<> ]*\([\w\-./[\]%~]+:\d+:\d+\)$/),
    )
    .max(8),
  /** The path without what comes after it. */
  page: z
    .string()
    .max(300)
    .regex(/^\/[\w\-./:%]*$/),
});
export type ErrorReport = z.infer<typeof errorReportSchema>;
