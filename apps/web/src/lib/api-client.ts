import type { z } from 'zod';

const REQUEST_TIMEOUT_MS = 15_000;

/** The API could not be reached, or it answered in an unexpected format. */
export class ApiError extends Error {
  override readonly name = 'ApiError';

  constructor(
    message: string,
    readonly status?: number,
    options?: ErrorOptions,
  ) {
    super(message, options);
  }
}

interface ApiGetOptions {
  /** Error statuses whose body still follows the schema, such as 503 from a readiness check. */
  readonly acceptStatuses?: readonly number[];
}

/** Reads from the API and checks the answer against a schema from `@armoosa/contracts`. */
export async function getJson<Schema extends z.ZodType>(
  url: string,
  schema: Schema,
  { acceptStatuses = [] }: ApiGetOptions = {},
): Promise<z.infer<Schema>> {
  let response: Response;
  try {
    response = await fetch(url, {
      cache: 'no-store',
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (cause) {
    throw new ApiError('The API is not reachable', undefined, { cause });
  }

  if (!response.ok && !acceptStatuses.includes(response.status)) {
    throw new ApiError('The API answered with an error', response.status);
  }

  const body: unknown = await response.json().catch(() => undefined);
  const result = schema.safeParse(body);
  if (!result.success) {
    throw new ApiError('The API answered in an unexpected format', response.status, {
      cause: result.error,
    });
  }
  return result.data;
}
