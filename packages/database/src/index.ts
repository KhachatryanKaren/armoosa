import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from './generated/client.js';

export { PrismaClient };

// Neon pauses an idle development database, so the first connection can take a few seconds.
const CONNECTION_TIMEOUT_MS = 10_000;

/** Creates a client for the given connection link. The caller closes it with `$disconnect()`. */
export function createDatabaseClient(connectionString: string): PrismaClient {
  const adapter = new PrismaPg({
    connectionString,
    connectionTimeoutMillis: CONNECTION_TIMEOUT_MS,
  });
  return new PrismaClient({ adapter });
}
