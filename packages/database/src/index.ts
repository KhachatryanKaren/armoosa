import { PrismaPg } from '@prisma/adapter-pg';
import { Prisma, PrismaClient } from './generated/client.js';

export * from './generated/client.js';
export { actAs, inContext, type DatabaseContext, type Transaction } from './context.js';

// Neon pauses an idle development database, so the first connection can take a few seconds.
const CONNECTION_TIMEOUT_MS = 10_000;

interface ClientOptions {
  /** Most connections opened at once by this process. */
  readonly maxConnections?: number;
}

/** Creates a client for the given connection link. The caller closes it with `$disconnect()`. */
export function createDatabaseClient(
  connectionString: string,
  { maxConnections = 10 }: ClientOptions = {},
): PrismaClient {
  const adapter = new PrismaPg({
    connectionString,
    connectionTimeoutMillis: CONNECTION_TIMEOUT_MS,
    max: maxConnections,
  });
  return new PrismaClient({ adapter });
}

/** Whether saving failed because a value that must be unique already exists. */
export function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}

/** Whether saving or deleting failed because another record is connected to this one. */
export function isReferenceViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2003';
}
