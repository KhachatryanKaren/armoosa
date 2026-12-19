import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { inContext } from './index.js';
import { startTestDatabase, type TestDatabase } from './testing.js';

describe('database isolation', () => {
  let database: TestDatabase;
  let ownCompany: string;
  let otherCompany: string;
  let anna: string;
  let boris: string;

  beforeAll(async () => {
    database = await startTestDatabase();
    const { client } = database;

    const create = async (slug: string) => {
      const user = await client.user.create({
        data: {
          email: `${slug}@example.com`,
          firstName: slug,
          lastName: 'Test',
          passwordHash: 'x',
        },
      });
      const company = await client.company.create({
        data: {
          name: slug,
          slug,
          settings: { create: {} },
          memberships: { create: { userId: user.id, role: 'OWNER' } },
        },
      });
      return { userId: user.id, companyId: company.id };
    };
    ({ userId: anna, companyId: ownCompany } = await create('anna'));
    ({ userId: boris, companyId: otherCompany } = await create('boris'));
  });

  afterAll(async () => {
    await database.close();
  });

  it('shows nothing without a context', async () => {
    const counts = await inContext(database.client, {}, async (tx) => [
      await tx.user.count(),
      await tx.company.count(),
      await tx.companySettings.count(),
      await tx.membership.count(),
      await tx.session.count(),
      await tx.invitation.count(),
      await tx.auditEvent.count(),
    ]);
    expect(counts).toEqual([0, 0, 0, 0, 0, 0, 0]);
  });

  it('shows only the open company, even when another one is asked for', async () => {
    await inContext(database.client, { companyId: ownCompany }, async (tx) => {
      expect(await tx.company.findMany({ select: { id: true } })).toEqual([{ id: ownCompany }]);
      expect(await tx.user.findMany({ select: { id: true } })).toEqual([{ id: anna }]);
      expect(await tx.membership.count({ where: { companyId: otherCompany } })).toBe(0);
      expect(
        await tx.companySettings.updateMany({
          where: { companyId: otherCompany },
          data: { dwellMinutes: 1 },
        }),
      ).toEqual({ count: 0 });
    });
  });

  it('refuses to write into another company', async () => {
    const write = inContext(database.client, { companyId: ownCompany }, (tx) =>
      tx.membership.create({ data: { companyId: otherCompany, userId: anna, role: 'OWNER' } }),
    );
    await expect(write).rejects.toThrow(/row-level security/);
  });

  it('creates only the company of the open context', async () => {
    const id = randomUUID();
    const create = (companyId: string, slug: string) =>
      inContext(database.client, { companyId }, (tx) =>
        tx.company.create({ data: { id, name: slug, slug, settings: { create: {} } } }),
      );
    await expect(create(ownCompany, 'foreign')).rejects.toThrow(/row-level security/);
    await expect(create(id, 'registered')).resolves.toMatchObject({ id });
  });

  it('shows a person their own companies before one is opened', async () => {
    const companies = await inContext(database.client, { userId: boris }, (tx) =>
      tx.company.findMany({ select: { id: true } }),
    );
    expect(companies).toEqual([{ id: otherCompany }]);
  });

  it('shows the second step of a login to nobody else, also not to colleagues', async () => {
    await database.client.user.update({
      where: { id: anna },
      data: { twoStep: { create: { secret: 'x' } }, recoveryCodes: { create: { codeHash: 'x' } } },
    });
    const seen = (userId: string) =>
      inContext(database.client, { companyId: ownCompany, userId }, async (tx) => [
        await tx.twoStep.count(),
        await tx.recoveryCode.count(),
      ]);
    expect(await seen(anna)).toEqual([1, 1]);
    expect(await seen(boris)).toEqual([0, 0]);
  });

  it('does not keep the limited role or the context after the transaction', async () => {
    await inContext(database.client, { companyId: ownCompany }, (tx) => tx.company.count());
    const [row] = await database.client.$queryRaw<{ role: string; company: string | null }[]>`
      SELECT current_user::text AS role, current_setting('app.company_id', true) AS company`;
    expect(row?.role).not.toBe('armoosa_api');
    expect(row?.company ?? '').toBe('');
  });

  it('keeps the audit history unchangeable, even for the table owner', async () => {
    const event = {
      actorName: 'Anna',
      action: 'CREATE',
      entityType: 'vehicle',
      entityId: '1',
    } as const;
    await inContext(database.client, { companyId: ownCompany }, (tx) =>
      tx.auditEvent.create({ data: { companyId: ownCompany, ...event } }),
    );

    // In transactions, because the in-memory server closes the connection after a failed single query.
    await expect(
      database.client.$transaction((tx) =>
        tx.auditEvent.updateMany({ data: { actorName: 'Other' } }),
      ),
    ).rejects.toThrow(/append-only/);
    await expect(database.client.$transaction((tx) => tx.auditEvent.deleteMany())).rejects.toThrow(
      /append-only/,
    );
    expect(await database.client.auditEvent.count()).toBe(1);
  });

  it('never changes or deletes a seal of the history, and hides it from other companies', async () => {
    const data = { companyId: ownCompany, day: new Date('2020-03-01'), events: 1, seal: 'x' };
    await inContext(database.client, { companyId: ownCompany }, (tx) =>
      tx.auditSeal.create({ data }),
    );
    const { client } = database;
    await expect(
      client.$transaction((tx) => tx.auditSeal.updateMany({ data: { events: 2 } })),
    ).rejects.toThrow(/append-only/);
    await expect(client.$transaction((tx) => tx.auditSeal.deleteMany())).rejects.toThrow(
      /append-only/,
    );
    await expect(
      inContext(client, { companyId: ownCompany }, (tx) => tx.auditSeal.deleteMany()),
    ).rejects.toThrow(/permission denied/);
    await inContext(client, { companyId: otherCompany }, async (tx) => {
      expect(await tx.auditSeal.count()).toBe(0);
    });
  });

  it('protects every company table', async () => {
    const unprotected = await database.client.$queryRaw<{ name: string }[]>`
      SELECT relname::text AS name FROM pg_class
      WHERE relnamespace = 'public'::regnamespace AND relkind = 'r' AND NOT relrowsecurity`;
    expect(unprotected).toEqual([]);
  });
});
