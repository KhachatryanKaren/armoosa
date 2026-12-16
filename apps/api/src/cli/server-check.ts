import { loadRootEnv } from '@armoosa/config/load-root-env';
import { createDatabaseClient, type PrismaClient } from '@armoosa/database';
import { hasOwnRights } from '@armoosa/database/api-login';
import { readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { envSchema, type Env } from '../config/env-schema.js';
import { judge, type Facts, type Finding } from './server-findings.js';

const MIGRATIONS = fileURLToPath(
  new URL('../../../../packages/database/prisma/migrations/', import.meta.url),
);
const ANSWER_MS = 10_000;
const SIGNS: Record<Finding['state'], string> = {
  ok: '  OK  ',
  warning: ' NOTE ',
  problem: ' STOP ',
};

/** Asks one question. What cannot be answered is `null`, and errors are never printed: they can contain the link. */
async function ask<T>(
  link: string | undefined,
  question: (client: PrismaClient) => Promise<T>,
): Promise<T | null> {
  if (!link) {
    return null;
  }
  const client = createDatabaseClient(link, { maxConnections: 1 });
  try {
    return await question(client);
  } catch {
    return null;
  } finally {
    await client.$disconnect();
  }
}

async function missingMigrations(client: PrismaClient): Promise<string[]> {
  const rows = await client.$queryRaw<{ name: string }[]>`
    SELECT migration_name AS name FROM "_prisma_migrations"
    WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL`;
  const applied = new Set(rows.map(({ name }) => name));
  return readdirSync(MIGRATIONS, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !applied.has(entry.name))
    .map(({ name }) => name);
}

async function answers(address: string): Promise<boolean> {
  try {
    return (await fetch(address, { signal: AbortSignal.timeout(ANSWER_MS) })).ok;
  } catch {
    return false;
  }
}

async function collect(env: Env, file: string | undefined): Promise<Facts> {
  const clock = await ask(env.DATABASE_URL, async (client) => {
    // The first question also opens the connection, and that can take a while.
    await client.$queryRaw`SELECT 1`;
    const before = Date.now();
    const [row] = await client.$queryRaw<{ now: Date }[]>`SELECT clock_timestamp() AS now`;
    const middle = (before + Date.now()) / 2;
    return row === undefined ? null : Math.abs(row.now.getTime() - middle) / 1000;
  });
  return {
    isProduction: env.NODE_ENV === 'production',
    webUrl: env.WEB_URL,
    operatorEmail: env.OPERATOR_EMAIL !== undefined,
    /** Windows has no such rights, so there everything looks open. */
    isEnvFileOpen: file !== undefined && (statSync(file).mode & 0o077) !== 0,
    clockSeconds: clock,
    isDatabaseOwner: await ask(env.DATABASE_URL, hasOwnRights),
    missingMigrations: await ask(process.env.DIRECT_URL, missingMigrations),
    websiteAnswers: await answers(new URL('/login', env.WEB_URL).href),
    apiAnswers: await answers(new URL('/api/v1/health/ready', env.WEB_URL).href),
  };
}

/** Looks whether everything is ready for real companies. It changes nothing. */
async function main(): Promise<void> {
  const file = loadRootEnv();
  const settings = envSchema.safeParse(process.env);
  const findings: readonly Finding[] = settings.success
    ? judge(await collect(settings.data, file))
    : settings.error.issues.map(({ path, message }) => ({
        state: 'problem',
        text: `${path.join('.')} in .env: ${message}`,
      }));
  for (const { state, text } of findings) {
    process.stdout.write(`[${SIGNS[state]}] ${text}\n`);
  }
  const problems = findings.filter(({ state }) => state === 'problem').length;
  process.stdout.write(
    problems === 0
      ? '\nNothing stops real companies from using this server.\n'
      : `\nNot ready for real companies. Things to solve: ${problems}\n`,
  );
  process.exitCode = problems === 0 ? 0 : 1;
}

await main();
