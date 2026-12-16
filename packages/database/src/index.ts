import { PrismaPg } from '@prisma/adapter-pg';
import { FastClient } from './fast-client.js';
import { Prisma, PrismaClient } from './generated/client.js';

export * from './generated/client.js';
export { actAs, inContext, together, type DatabaseContext, type Transaction } from './context.js';

// Neon pauses an idle development database, so the first connection can take a few seconds.
const CONNECTION_TIMEOUT_MS = 10_000;
// Opening a connection takes several trips to the server, so it stays open between two pages.
// Shorter than the five minutes after which Neon pauses the database.
const IDLE_TIMEOUT_MS = 4 * 60_000;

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
    idleTimeoutMillis: IDLE_TIMEOUT_MS,
    keepAlive: true,
    max: maxConnections,
    pipeline: true,
    Client: FastClient,
  });
  return new PrismaClient({ adapter });
}

/** Whether saving failed because a value that must be unique already exists. */
export function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}

/** Whether the row to change was not found, for example because it has just been changed. */
export function isMissingRow(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025';
}

/** Whether saving or deleting failed because another record is connected to this one. */
export function isReferenceViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2003';
}
