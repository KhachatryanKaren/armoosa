import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import { readdir, readFile } from 'node:fs/promises';
import { createDatabaseClient, type PrismaClient } from './index.js';

const MIGRATIONS = new URL('../prisma/migrations/', import.meta.url);

export interface TestDatabase {
  /** Connected as the table owner, without row-level security. */
  readonly client: PrismaClient;
  close(): Promise<void>;
}

/** Starts an empty PostgreSQL in memory with all migrations applied. For tests only. */
export async function startTestDatabase(): Promise<TestDatabase> {
  const db = await PGlite.create();
  const entries = await readdir(MIGRATIONS, { withFileTypes: true });
  const names = entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name);
  for (const name of names.sort()) {
    await db.exec(await readFile(new URL(`${name}/migration.sql`, MIGRATIONS), 'utf8'));
  }

  // Port 0 lets the system choose a free one.
  const server = new PGLiteSocketServer({ db, host: '127.0.0.1', port: 0 });
  await server.start();
  const client = createDatabaseClient(
    `postgresql://postgres:postgres@${server.getServerConn()}/postgres?sslmode=disable`,
    // The in-memory database serves one connection.
    { maxConnections: 1 },
  );

  return {
    client,
    async close() {
      await client.$disconnect();
      await server.stop();
      await db.close();
    },
  };
}
