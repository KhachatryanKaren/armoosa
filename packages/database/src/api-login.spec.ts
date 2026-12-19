import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { API_LOGIN, hasOwnRights, prepareApiLogin, withApiLogin } from './api-login.js';
import { actAs, type Transaction } from './index.js';
import { startTestDatabase, type TestDatabase } from './testing.js';

const PASSWORD = 'a'.repeat(40);

describe('database login of the API', () => {
  let database: TestDatabase;

  beforeAll(async () => {
    database = await startTestDatabase();
    await prepareApiLogin(database.client, PASSWORD);
  });

  afterAll(async () => {
    await database.close();
  });

  /** Connected with the login, before switching to the limited role. */
  const asLogin = async <T>(work: (tx: Transaction) => Promise<T>): Promise<T> => {
    try {
      return await database.client.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT set_config('session_authorization', ${API_LOGIN}, true)`;
        return work(tx);
      });
    } finally {
      // The in-memory database has one session and does not go back by itself.
      await database.client.$executeRaw`SET SESSION AUTHORIZATION postgres`;
    }
  };
  /** What a transaction of the API can do. */
  const asApi = <T>(work: (tx: Transaction) => Promise<T>) =>
    asLogin(async (tx) => {
      await actAs(tx, {});
      return work(tx);
    });

  it('can read nothing until it switches to the limited role', async () => {
    await expect(asLogin((tx) => tx.company.count())).rejects.toThrow(/denied/);
    expect(await asApi((tx) => tx.company.count())).toBe(0);
  });

  it('cannot become the owner or change the structure', async () => {
    const commands = [
      'SET ROLE postgres',
      'CREATE TABLE "stolen" (id int)',
      'ALTER TABLE "company" DISABLE ROW LEVEL SECURITY',
      'DROP TABLE "audit_event"',
      'DELETE FROM "audit_event"',
    ];
    for (const command of commands) {
      await expect(
        asLogin((tx) => tx.$executeRawUnsafe(command)),
        command,
      ).rejects.toThrow(/denied|must be owner/);
      await expect(
        asApi((tx) => tx.$executeRawUnsafe(command)),
        command,
      ).rejects.toThrow(/denied|must be owner/);
    }
  });

  it('is told apart from the owner', async () => {
    expect(await hasOwnRights(database.client)).toBe(true);
    expect(await asLogin(hasOwnRights)).toBe(false);
  });

  it('can get a new password, but no unsafe one', async () => {
    await prepareApiLogin(database.client, 'b'.repeat(40));
    await expect(prepareApiLogin(database.client, `${PASSWORD}'; --`)).rejects.toThrow('password');
    await expect(prepareApiLogin(database.client, 'short')).rejects.toThrow('password');
  });

  it('keeps the address and the options of the link', () => {
    const link = 'postgresql://owner:secret@host-pooler.example.com/main?sslmode=require';
    expect(withApiLogin(link, PASSWORD)).toBe(
      `postgresql://${API_LOGIN}:${PASSWORD}@host-pooler.example.com/main?sslmode=require`,
    );
  });
});
