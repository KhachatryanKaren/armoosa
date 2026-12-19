import { auditPageSchema, historyCheckSchema, type HistoryProblem } from '@armoosa/contracts';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PASSWORD, startTestApi, type Browser, type TestApi } from '../testing.js';

const MINUTE = 60_000;
/** Shortly after midnight, when the day before is sealed. */
const NIGHT = new Date('2020-03-05T00:10:00Z');

describe('change history', () => {
  let api: TestApi;
  let owner: Browser;
  let email: string;
  let companyId: string;
  let companyNumber = 0;

  const path = (rest: string) => `/api/v1/companies/${companyId}/${rest}`;

  beforeAll(async () => {
    api = await startTestApi();
  });
  afterAll(() => api.close());

  beforeEach(async () => {
    companyNumber += 1;
    const company = await api.createCompany(`history-${companyNumber}`);
    ({ companyId, ownerEmail: email } = company);
    owner = await api.join(company.token);
  });

  describe('password', () => {
    const closed = { error: { code: 'password_needed' } };

    it('is needed again, for each device and company, and only for 15 minutes', async () => {
      for (const page of ['audit', 'audit/check']) {
        expect((await owner.get(path(page)).expect(403)).body).toMatchObject(closed);
      }
      const refused = await owner.post(path('audit/open')).send({ password: 'wrong' }).expect(400);
      expect(refused.body).toMatchObject({ error: { fields: { password: 'wrong_password' } } });
      await owner.get(path('audit')).expect(403);

      await api.openHistory(owner, companyId);
      const page = auditPageSchema.parse((await owner.get(path('audit')).expect(200)).body);
      expect(page.items[0]).toMatchObject({ action: 'READ', entityType: 'history' });
      expect(page.closesInSeconds).toBeGreaterThan(14 * 60);
      expect(page.closesInSeconds).toBeLessThanOrEqual(15 * 60);

      const second = api.browser();
      await second.post('/api/v1/auth/login').send({ email, password: PASSWORD }).expect(204);
      await second.get(path('audit')).expect(403);
    });

    it('closes after 15 minutes', async () => {
      await api.openHistory(owner, companyId);
      await tamper(
        `UPDATE audit_event SET created_at = created_at - interval '16 minutes'
         WHERE company_id = '${companyId}' AND entity_type = 'history'`,
      );
      expect((await owner.get(path('audit')).expect(403)).body).toMatchObject(closed);
    });
  });

  /** Changes the data like somebody with full access to the database. */
  const tamper = (sql: string) =>
    api.client.$transaction([
      api.client.$executeRawUnsafe(`SET LOCAL session_replication_role = replica`),
      api.client.$executeRawUnsafe(sql),
    ]);

  describe('seals', () => {
    /** Two events on each of three days. The other events of the test are from today. */
    beforeEach(async () => {
      await api.client.auditEvent.createMany({
        data: ['2020-03-01', '2020-03-02', '2020-03-04'].flatMap((day) =>
          ['00:00:00.000', '23:59:59.999'].map((time) => ({
            companyId,
            actorName: 'Anna Demo',
            action: 'UPDATE' as const,
            entityType: 'sample',
            entityId: `${day} ${time}`,
            before: { name: 'Old', b: null, list: [1, 2.5] },
            after: { name: 'Ընկեր', b: true, list: [] },
            createdAt: new Date(`${day}T${time}Z`),
          })),
        ),
      });
    });

    const check = async () => {
      await api.openHistory(owner, companyId);
      return historyCheckSchema.parse((await owner.get(path('audit/check')).expect(200)).body);
    };
    const problems = async (): Promise<HistoryProblem[]> => (await check()).problems;
    const days = async () =>
      (await api.client.auditSeal.findMany({ where: { companyId }, orderBy: { day: 'asc' } })).map(
        ({ day }) => day.toISOString().slice(0, 10),
      );

    it('seals finished days once and finds nothing wrong', async () => {
      expect(await check()).toEqual({ sealedUntil: null, events: 0, problems: [] });
      // Ten minutes after midnight the last day is surely complete. Before that it waits.
      await api.sealHistories(new Date(NIGHT.getTime() - MINUTE));
      expect(await days()).toEqual(['2020-03-01', '2020-03-02']);

      await Promise.all([api.sealHistories(NIGHT), api.sealHistories(NIGHT)]);
      expect(await days()).toEqual(['2020-03-01', '2020-03-02', '2020-03-04']);
      expect(await check()).toMatchObject({ sealedUntil: '2020-03-04', problems: [] });
      expect(api.emails.filter(({ to }) => to === email)).toEqual([]);
    });

    it.each([
      [
        'a changed value',
        `UPDATE audit_event SET after = '{"name":"Other"}' WHERE entity_id LIKE '2020-03-02 00%'`,
        [{ day: '2020-03-02', sealedEvents: 2, foundEvents: 2 }],
      ],
      [
        'another name',
        `UPDATE audit_event SET actor_name = 'Boris' WHERE entity_id LIKE '2020-03-01 23%'`,
        [{ day: '2020-03-01', sealedEvents: 2, foundEvents: 2 }],
      ],
      [
        'a deleted event',
        `DELETE FROM audit_event WHERE entity_id LIKE '2020-03-04 23%'`,
        [{ day: '2020-03-04', sealedEvents: 2, foundEvents: 1 }],
      ],
      [
        'a deleted day',
        `DELETE FROM audit_event WHERE entity_id LIKE '2020-03-02%'`,
        [{ day: '2020-03-02', sealedEvents: 2, foundEvents: 0 }],
      ],
      [
        'an event moved to a quiet day',
        `UPDATE audit_event SET created_at = '2020-03-03T10:00:00Z' WHERE entity_id LIKE '2020-03-02 23%'`,
        [
          { day: '2020-03-02', sealedEvents: 2, foundEvents: 1 },
          { day: '2020-03-03', sealedEvents: null, foundEvents: 1 },
        ],
      ],
      [
        'a removed seal',
        `DELETE FROM audit_seal WHERE day = '2020-03-02'`,
        [
          { day: '2020-03-02', sealedEvents: null, foundEvents: 2 },
          // The next seal was made on top of the missing one.
          { day: '2020-03-04', sealedEvents: 2, foundEvents: 2 },
        ],
      ],
    ])('notices %s', async (_, sql, expected) => {
      await api.sealHistories(NIGHT);
      await tamper(`${sql} AND company_id = '${companyId}'`);
      expect(await problems()).toEqual(expected);

      // The next night does not seal the changed days again, and warns the owner once.
      await api.sealHistories(NIGHT);
      await api.sealHistories(NIGHT);
      expect(await problems()).toEqual(expected);
      const emails = api.emails.filter(({ to }) => to === email);
      expect(emails).toHaveLength(1);
      expect(JSON.stringify(emails)).toContain(expected.map(({ day }) => day).join(', '));
      const events = await owner.get(path('audit?entityType=history_seal')).expect(200);
      expect(auditPageSchema.parse(events.body).items.map(({ entityId }) => entityId)).toEqual(
        expected.map(({ day }) => day).reverse(),
      );
    });

    it('keeps the same fingerprint for the same events for ever', async () => {
      const id = '01900000-0000-7000-8000-000000000001';
      await tamper(
        `INSERT INTO company (id, name, slug, updated_at) VALUES ('${id}', 'Fixed', 'fixed', now())`,
      );
      await api.client.auditEvent.create({
        data: {
          id,
          companyId: id,
          actorName: 'Anna Demo',
          action: 'CREATE',
          entityType: 'sample',
          entityId: '1',
          after: { b: 1.5, a: 'Ընկեր' },
          createdAt: new Date('2020-03-01T10:00:00.120Z'),
        },
      });
      await api.sealHistories(NIGHT);
      const { seal } = await api.client.auditSeal.findFirstOrThrow({ where: { companyId: id } });
      // If this fails, all seals that already exist would stop fitting. Do not change the value.
      expect(seal).toMatchInlineSnapshot(`"RL-Fc3VP-Ng0eg_NTrczCEeY9XFYi5D1-hRjGMnjUHY"`);
    });
  });
});
