import {
  auditPageSchema,
  companySettingsSchema,
  createdInvitationSchema,
  sessionSchema,
  teamSchema,
  type AccessInput,
} from '@armoosa/contracts';
import { PRESETS } from '@armoosa/domain';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PASSWORD, startTestApi, type Browser, type TestApi } from './testing.js';

describe('login, team, settings and audit', () => {
  let api: TestApi;
  let owner: Browser;
  let ownerEmail: string;
  let companyId: string;
  let companyNumber = 0;

  const path = (rest: string, company = companyId) => `/api/v1/companies/${company}/${rest}`;

  async function invite(by: Browser, email: string, access: AccessInput): Promise<string> {
    const response = await by
      .post(path('team/invitations'))
      .send({ email, firstName: 'New', lastName: 'Person', ...access })
      .expect(201);
    return createdInvitationSchema.parse(response.body).token;
  }

  async function memberId(email: string): Promise<string> {
    const team = teamSchema.parse((await owner.get(path('team')).expect(200)).body);
    const member = team.members.find((candidate) => candidate.email === email);
    return member?.id ?? expect.fail(`${email} is not in the team`);
  }

  beforeAll(async () => {
    api = await startTestApi();
  });

  afterAll(async () => {
    await api.close();
  });

  beforeEach(async () => {
    companyNumber += 1;
    const company = await api.createCompany(`company-${companyNumber}`);
    ({ companyId, ownerEmail } = company);
    owner = await api.join(company.token);
  });

  describe('login', () => {
    it('opens a session and describes the person and their companies', async () => {
      const browser = api.browser();
      await browser.get('/api/v1/auth/session').expect(401);
      await browser
        .post('/api/v1/auth/login')
        .send({ email: ownerEmail.toUpperCase(), password: PASSWORD })
        .expect(204);

      const { body } = await browser.get('/api/v1/auth/session').expect(200);
      const session = sessionSchema.parse(body);
      expect(session.user.email).toBe(ownerEmail);
      expect(session.companies).toMatchObject([
        { id: companyId, role: 'OWNER', timezone: 'America/Los_Angeles' },
      ]);
      expect(JSON.stringify(body)).not.toContain('argon2');
    });

    it('gives the same answer for a wrong password and an unknown email', async () => {
      const attempt = async (email: string) => {
        const response = await api
          .browser()
          .post('/api/v1/auth/login')
          .send({ email, password: 'wrong password' })
          .expect(401);
        return response.body as unknown;
      };
      expect(await attempt(ownerEmail)).toEqual(await attempt('nobody@example.com'));
    });

    it('uses cookies that scripts cannot read', async () => {
      const response = await api
        .browser()
        .post('/api/v1/auth/login')
        .send({ email: ownerEmail, password: PASSWORD });
      const cookies = response.headers['set-cookie'] as unknown as string[];
      expect(cookies).toHaveLength(2);
      expect(cookies.every((cookie) => /HttpOnly; SameSite=Lax/.test(cookie))).toBe(true);
    });

    it('refuses writes that come from another site', async () => {
      await owner.post('/api/v1/auth/logout').set('Origin', 'https://evil.example').expect(403);
      await owner.get('/api/v1/auth/session').expect(200);
    });

    it('ends access at once after logout', async () => {
      const response = await owner.post('/api/v1/auth/logout').expect(204);
      expect(response.headers['set-cookie']).toHaveLength(2);
      const open = await api.client.session.count({
        where: { user: { email: ownerEmail }, revokedAt: null },
      });
      expect(open).toBe(0);
    });

    it('slows down guessing', async () => {
      const browser = api.browser();
      const statuses: number[] = [];
      for (let attempt = 0; attempt < 11; attempt += 1) {
        const response = await browser
          .post('/api/v1/auth/login')
          .send({ email: ownerEmail, password: 'wrong password' });
        statuses.push(response.status);
      }
      expect(statuses).toEqual([...Array<number>(10).fill(401), 429]);
    });

    it('names the wrong fields', async () => {
      const response = await api
        .browser()
        .post('/api/v1/auth/login')
        .send({ email: 'not an email', password: '' })
        .expect(400);
      expect(response.body).toMatchObject({
        error: {
          code: 'validation_failed',
          fields: { email: 'invalid_format', password: 'too_small' },
        },
      });
    });
  });

  describe('refresh', () => {
    const refreshCookie = (headers: Record<string, unknown>): string => {
      const cookies = headers['set-cookie'] as string[];
      return (
        cookies.find((cookie) => cookie.startsWith('refresh='))?.split(';')[0] ??
        expect.fail('no refresh cookie')
      );
    };
    const refreshWith = (cookie: string) =>
      api.browser().post('/api/v1/auth/refresh').set('Cookie', cookie);
    const login = async () => {
      const response = await api
        .browser()
        .post('/api/v1/auth/login')
        .send({ email: ownerEmail, password: PASSWORD });
      return refreshCookie(response.headers);
    };

    it('changes the token each time and lets a parallel tab through', async () => {
      const first = await login();
      const second = refreshCookie((await refreshWith(first).expect(204)).headers);
      expect(second).not.toBe(first);

      const parallel = await refreshWith(first).expect(204);
      expect(parallel.headers['set-cookie']).toHaveLength(1);
      await refreshWith(second).expect(204);
    });

    it('ends the session when an old token is used later', async () => {
      const first = await login();
      const second = refreshCookie((await refreshWith(first).expect(204)).headers);
      await api.client.session.updateMany({ data: { rotatedAt: new Date(Date.now() - 60_000) } });

      await refreshWith(first).expect(401);
      await refreshWith(second).expect(401);
    });

    it('refuses an expired session', async () => {
      const token = await login();
      await api.client.session.updateMany({ data: { expiresAt: new Date(0) } });
      await refreshWith(token).expect(401);
    });
  });

  describe('invitations', () => {
    it('works once', async () => {
      const token = await invite(owner, `once@${companyId}.com`, {
        role: 'EMPLOYEE',
        permissions: [],
      });
      const preview = await api
        .browser()
        .post('/api/v1/auth/invitations/preview')
        .send({ token })
        .expect(200);
      expect(preview.body).toMatchObject({ hasAccount: false, role: 'EMPLOYEE' });

      await api.join(token);
      await api.browser().post('/api/v1/auth/invitations/preview').send({ token }).expect(404);
    });

    it('stops after it is revoked, replaced or expired', async () => {
      const email = `stop@${companyId}.com`;
      const access: AccessInput = { role: 'EMPLOYEE', permissions: [] };
      const isOpen = async (token: string) => {
        const { status } = await api
          .browser()
          .post('/api/v1/auth/invitations/preview')
          .send({ token });
        return status === 200;
      };

      const replaced = await invite(owner, email, access);
      const current = await invite(owner, email, access);
      expect([await isOpen(replaced), await isOpen(current)]).toEqual([false, true]);

      const team = teamSchema.parse((await owner.get(path('team'))).body);
      expect(team.invitations).toHaveLength(1);
      await owner.delete(path(`team/invitations/${team.invitations[0]?.id}`)).expect(204);
      expect(await isOpen(current)).toBe(false);

      const expired = await invite(owner, email, access);
      await api.client.invitation.updateMany({ data: { expiresAt: new Date(0) } });
      expect(await isOpen(expired)).toBe(false);
    });

    it('adds a second company to an existing login, with its password', async () => {
      const second = await api.createCompany(`second-${companyNumber}`);
      await api.client.invitation.updateMany({
        where: { companyId: second.companyId },
        data: { email: ownerEmail },
      });
      const accept = (password: string) =>
        api
          .browser()
          .post('/api/v1/auth/invitations/accept')
          .send({ token: second.token, hasAccount: true, password });

      await accept('wrong password').expect(401);
      await accept(PASSWORD).expect(204);
      const session = sessionSchema.parse((await owner.get('/api/v1/auth/session')).body);
      expect(session.companies.map(({ id }) => id).sort()).toEqual(
        [companyId, second.companyId].sort(),
      );
    });

    it('cannot take over an existing account by choosing a new password', async () => {
      const second = await api.createCompany(`takeover-${companyNumber}`);
      await api.client.invitation.updateMany({
        where: { companyId: second.companyId },
        data: { email: ownerEmail },
      });
      await api
        .browser()
        .post('/api/v1/auth/invitations/accept')
        .send({
          token: second.token,
          hasAccount: false,
          firstName: 'A',
          lastName: 'B',
          password: 'another long password',
        })
        .expect(409);
    });
  });

  describe('team', () => {
    it('keeps companies apart', async () => {
      const other = await api.createCompany(`other-${companyNumber}`);
      await api.join(other.token);
      for (const page of ['team', 'settings', 'audit']) {
        await owner.get(path(page, other.companyId)).expect(404);
      }
      await owner.get(path('team', 'not-an-id')).expect(404);
    });

    it('does not let anyone give or remove more than they have', async () => {
      const adminEmail = `admin@${companyId}.com`;
      const admin = await api.join(
        await invite(owner, adminEmail, { role: 'ADMIN', permissions: [...PRESETS.admin] }),
      );
      const strongEmail = `strong@${companyId}.com`;
      await api.join(
        await invite(owner, strongEmail, { role: 'EMPLOYEE', permissions: ['audit:view'] }),
      );

      await admin
        .post(path('team/invitations'))
        .send({
          email: 'x@example.com',
          firstName: 'X',
          lastName: 'Y',
          role: 'EMPLOYEE',
          permissions: ['members:view'],
        })
        .expect(403);
      await admin.delete(path(`team/${await memberId(strongEmail)}`)).expect(403);
      await admin.delete(path(`team/${await memberId(ownerEmail)}`)).expect(403);
      await admin
        .put(path(`team/${await memberId(adminEmail)}`))
        .send({ role: 'ADMIN', permissions: [] })
        .expect(403);
      await admin.get(path('audit')).expect(403);
    });

    it('refuses to make someone an owner', async () => {
      await owner
        .post(path('team/invitations'))
        .send({
          email: 'x@example.com',
          firstName: 'X',
          lastName: 'Y',
          role: 'OWNER',
          permissions: [],
        })
        .expect(400);
    });

    it('applies changed and removed access immediately', async () => {
      const email = `worker@${companyId}.com`;
      const worker = await api.join(
        await invite(owner, email, { role: 'EMPLOYEE', permissions: ['settings:edit'] }),
      );
      await worker.get(path('settings')).expect(200);
      await worker.get(path('team')).expect(403);

      const id = await memberId(email);
      await owner
        .put(path(`team/${id}`))
        .send({ role: 'EMPLOYEE', permissions: ['team:view'] })
        .expect(204);
      await worker.get(path('settings')).expect(403);
      await worker.get(path('team')).expect(200);

      await owner.delete(path(`team/${id}`)).expect(204);
      await worker.get(path('team')).expect(404);
    });

    it('gives drivers no office access', async () => {
      const driver = await api.join(
        await invite(owner, `driver@${companyId}.com`, {
          role: 'DRIVER',
          permissions: ['trips:view'],
        }),
      );
      await driver.get(path('team')).expect(403);
      const session = sessionSchema.parse((await driver.get('/api/v1/auth/session')).body);
      expect(session.companies[0]?.permissions).toEqual([]);
    });
  });

  it('saves settings and records exactly what changed', async () => {
    const before = companySettingsSchema.parse((await owner.get(path('settings'))).body);
    expect(before).toMatchObject({ pickupWindowMinutes: 15, lateCancelHours: 24 });

    await owner
      .put(path('settings'))
      .send({ ...before, timezone: 'Mars/Base' })
      .expect(400);
    await owner
      .put(path('settings'))
      .send({ ...before, dwellMinutes: 20 })
      .expect(200);
    // Saving the same values again is not a change.
    await owner
      .put(path('settings'))
      .send({ ...before, dwellMinutes: 20 })
      .expect(200);

    const response = await owner.get(path('audit?entityType=settings')).expect(200);
    const { items } = auditPageSchema.parse(response.body);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      action: 'UPDATE',
      actorName: 'Test Person',
      before: { dwellMinutes: 15 },
      after: { dwellMinutes: 20 },
    });
  });

  it('pages through the audit history without gaps', async () => {
    await api.client.auditEvent.createMany({
      data: Array.from({ length: 120 }, (_, index) => ({
        companyId,
        actorName: 'Test',
        action: 'CREATE' as const,
        entityType: 'sample',
        entityId: String(index),
      })),
    });
    const seen = new Set<string>();
    let cursor: string | null = null;
    do {
      const query: string = cursor === null ? '' : `&cursor=${cursor}`;
      const response = await owner.get(path(`audit?entityType=sample${query}`)).expect(200);
      const page = auditPageSchema.parse(response.body);
      page.items.forEach(({ entityId }) => seen.add(entityId));
      cursor = page.nextCursor;
    } while (cursor !== null);
    expect(seen.size).toBe(120);
  });
});
