import type { Prisma, PrismaClient } from './generated/client.js';

export type Transaction = Prisma.TransactionClient;

/** Who is asking. Row-level security shows only the rows that match. */
export interface DatabaseContext {
  readonly companyId?: string;
  readonly userId?: string;
  readonly email?: string;
  readonly tokenHash?: string;
}

// The wait covers the first connection to a paused database.
const TRANSACTION_OPTIONS = { maxWait: 10_000, timeout: 15_000 };

/**
 * Replaces the context of an open transaction and switches it to the limited role.
 * Both end together with the transaction, so a shared connection never keeps them.
 */
export async function actAs(tx: Transaction, context: DatabaseContext): Promise<void> {
  await tx.$queryRaw`SELECT
    set_config('role', 'armoosa_api', true),
    set_config('app.company_id', ${context.companyId ?? ''}, true),
    set_config('app.user_id', ${context.userId ?? ''}, true),
    set_config('app.email', ${context.email ?? ''}, true),
    set_config('app.token_hash', ${context.tokenHash ?? ''}, true)`;
}

/** Runs the work in one transaction that can only reach rows of the given context. */
export function inContext<T>(
  client: PrismaClient,
  context: DatabaseContext,
  work: (tx: Transaction) => Promise<T>,
): Promise<T> {
  return client.$transaction(async (tx) => {
    await actAs(tx, context);
    return work(tx);
  }, TRANSACTION_OPTIONS);
}

type Results<T extends readonly (() => Promise<unknown>)[]> = {
  [K in keyof T]: Awaited<ReturnType<T[K]>>;
};

/**
 * Asks several independent questions of one transaction in a single trip to the database.
 * Prisma puts questions that start in the same moment in a line, so each one gets its own moment.
 * Only for reading: the order in which they finish is not known.
 */
export function together<const T extends readonly (() => Promise<unknown>)[]>(
  ...questions: T
): Promise<Results<T>> {
  return Promise.all(
    questions.map(async (ask) => {
      await new Promise((resolve) => setImmediate(resolve));
      return ask();
    }),
  ) as Promise<Results<T>>;
}
