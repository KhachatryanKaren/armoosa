import { loadRootEnv } from '@armoosa/config/load-root-env';
import { createDatabaseClient, type PrismaClient } from '@armoosa/database';
import { checkApiLogin, prepareApiLogin, withApiLogin } from '@armoosa/database/api-login';
import { randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { setTimeout } from 'node:timers/promises';
import { replaceEnvValue } from './env-file.js';

/** A hosted database may need a moment until it knows a new password. */
const TRIES = 5;
const PAUSE_MS = 2_000;

async function use<T>(link: string, work: (client: PrismaClient) => Promise<T>): Promise<T> {
  const client = createDatabaseClient(link, { maxConnections: 1 });
  try {
    return await work(client);
  } finally {
    await client.$disconnect();
  }
}

async function check(link: string): Promise<void> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      await use(link, checkApiLogin);
      return;
    } catch (error) {
      if (attempt === TRIES) {
        throw error;
      }
      await setTimeout(PAUSE_MS);
    }
  }
}

/**
 * Gives the API its own database login and saves its link as `DATABASE_URL` in the root `.env`.
 * Doing it again changes the password. Secrets are never printed, not even inside an error.
 */
async function main(): Promise<void> {
  const file = loadRootEnv();
  const { DATABASE_URL: current, DIRECT_URL: owner } = process.env;
  if (file === undefined || !current || !owner) {
    process.stderr.write(
      'DATABASE_URL and DIRECT_URL are needed in the .env file of the project\n',
    );
    process.exitCode = 1;
    return;
  }

  let step = 'create the login';
  try {
    const password = randomBytes(32).toString('base64url');
    const link = withApiLogin(current, password);
    // Found before anything is changed in the database.
    const next = replaceEnvValue(readFileSync(file, 'utf8'), 'DATABASE_URL', link);

    await use(owner, (client) => prepareApiLogin(client, password));
    step = 'check the login';
    await check(link);
    step = 'save the new link in .env';
    writeFileSync(file, next);
    process.stdout.write(
      'The API has its own database login now. It is saved in .env and checked.\n' +
        'Stop the running app and start it again, so it uses the new login.\n',
    );
  } catch (error) {
    const code = error instanceof Error && 'code' in error ? ` (${String(error.code)})` : '';
    process.stderr.write(`Could not ${step}${code}. It is safe to run this command again.\n`);
    process.exitCode = 1;
  }
}

await main();
