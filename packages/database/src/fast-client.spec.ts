import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { inContext, together } from './index.js';
import { startTestDatabase, type TestDatabase } from './testing.js';

describe('fast connection', () => {
  let database: TestDatabase;

  beforeAll(async () => {
    database = await startTestDatabase();
    await database.client.$executeRaw`
      CREATE TABLE "note" (id int UNIQUE DEFERRABLE INITIALLY DEFERRED)`;
  });

  afterAll(async () => {
    await database.close();
  });

  const write = (...ids: number[]) =>
    database.client.$transaction(async (tx) => {
      for (const id of ids) {
        await tx.$executeRaw`INSERT INTO "note" VALUES (${id})`;
      }
    });
  const count = async () => {
    const rows = await database.client.$queryRaw<{ id: number }[]>`SELECT id FROM "note"`;
    return rows.length;
  };

  it('tells when saving fails only at the very end', async () => {
    await write(1);
    await expect(write(2, 2)).rejects.toThrow();
    expect(await count()).toBe(1);
  });

  it('takes everything back after an error', async () => {
    const before = await count();
    await expect(
      database.client.$transaction(async (tx) => {
        await tx.$executeRaw`INSERT INTO "note" VALUES (10)`;
        throw new Error('stop');
      }),
    ).rejects.toThrow('stop');
    expect(await count()).toBe(before);
  });

  it('keeps the context of each transaction when many are open', async () => {
    const ids = Array.from({ length: 10 }, () => crypto.randomUUID());
    const seen = await Promise.all(
      ids.map((companyId) =>
        inContext(database.client, { companyId }, (tx) =>
          together(
            () =>
              tx.$queryRaw`SELECT current_setting('app.company_id') AS id, current_user AS role`,
            () => tx.company.count(),
          ),
        ),
      ),
    );
    expect(seen).toEqual(ids.map((id) => [[{ id, role: 'armoosa_api' }], 0]));
    const [after] = await database.client.$queryRaw<{ id: string | null }[]>`
      SELECT NULLIF(current_setting('app.company_id', true), '') AS id`;
    expect(after?.id).toBeNull();
  });

  it('gives answers in the order of the questions and passes on an error', async () => {
    await database.client.$transaction(async (tx) => {
      const answers = await together(
        () => tx.$queryRaw`SELECT 1 AS n, pg_sleep(0.02)::text`,
        () => tx.user.count(),
        () => Promise.resolve('text'),
      );
      expect(answers).toEqual([[{ n: 1, pg_sleep: '' }], 0, 'text']);
    });
    await expect(
      database.client.$transaction((tx) =>
        together(
          () => tx.user.count(),
          () => Promise.reject(new Error('stop')),
        ),
      ),
    ).rejects.toThrow('stop');
    expect(await database.client.user.count()).toBe(0);
  });
});
