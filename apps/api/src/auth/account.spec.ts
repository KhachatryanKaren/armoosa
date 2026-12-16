import {
  auditPageSchema,
  sessionSchema,
  signedInDevicesSchema,
  twoStepSecretSchema,
} from '@armoosa/contracts';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PASSWORD, startTestApi, type Browser, type TestApi } from '../testing.js';
import { stepAt, totpCode } from './totp.js';

const AUTH = '/api/v1/auth';
const NEW_PASSWORD = 'another long password';

describe('own login', () => {
  let api: TestApi;
  let owner: Browser;
  let email: string;
  let companyId: string;
  let companyNumber = 0;

  beforeAll(async () => {
    api = await startTestApi();
  });
  afterAll(() => api.close());

  beforeEach(async () => {
    companyNumber += 1;
    const company = await api.createCompany(`account-${companyNumber}`);
    ({ companyId, ownerEmail: email } = company);
    owner = await api.join(company.token);
  });

  const signIn = async (password = PASSWORD, status = 204): Promise<Browser> => {
    const browser = api.browser();
    await browser
      .post(`${AUTH}/login`)
      .set('User-Agent', 'Second browser')
      .send({ email, password })
      .expect(status);
    return browser;
  };
  const devices = async (browser = owner) =>
    signedInDevicesSchema.parse((await browser.get(`${AUTH}/devices`).expect(200)).body);

  describe('devices', () => {
    it('lists where the person is signed in, and nobody else', async () => {
      const other = await api.createCompany(`account-other-${companyNumber}`);
      await api.join(other.token);
      await signIn();
      const left = await signIn();
      await left.post(`${AUTH}/logout`).expect(204);

      const list = await devices();
      expect(list).toHaveLength(2);
      expect(list.filter(({ isCurrent }) => isCurrent)).toHaveLength(1);
      expect(list.find(({ isCurrent }) => !isCurrent)).toMatchObject({
        userAgent: 'Second browser',
      });
      await api.browser().get(`${AUTH}/devices`).expect(401);
    });

    it('signs one device out at once', async () => {
      const second = await signIn();
      const third = await signIn();
      const id = (await devices(second)).find(({ isCurrent }) => isCurrent)?.id;
      await owner.delete(`${AUTH}/devices/${id}`).expect(204);
      await owner.delete(`${AUTH}/devices/${id}`).expect(404);

      await second.get(`${AUTH}/session`).expect(401);
      await second.post(`${AUTH}/refresh`).expect(401);
      await third.get(`${AUTH}/session`).expect(200);
    });

    it('cannot sign out another person', async () => {
      const other = await api.createCompany(`account-foreign-${companyNumber}`);
      const stranger = await api.join(other.token);
      const id = (await devices(stranger))[0]?.id;
      await owner.delete(`${AUTH}/devices/${id}`).expect(404);
      await owner.delete(`${AUTH}/devices/${randomUUID()}`).expect(404);
      await stranger.get(`${AUTH}/session`).expect(200);
    });

    it('signs all other devices out, which then cannot do the same', async () => {
      const second = await signIn();
      await owner.post(`${AUTH}/devices/sign-out-others`).expect(204);
      expect(await devices()).toHaveLength(1);
      // Its short access token is still valid, but the device is signed out.
      await second.post(`${AUTH}/devices/sign-out-others`).expect(401);
      await second.get(`${AUTH}/devices`).expect(401);
      await owner.get(`${AUTH}/session`).expect(200);
    });
  });

  describe('name', () => {
    const rename = (input: object) => owner.put(`${AUTH}/name`).send(input);
    const teamEvents = async () => {
      await api.openHistory(owner, companyId);
      const audit = await owner.get(`/api/v1/companies/${companyId}/audit?entityType=team_member`);
      return auditPageSchema.parse(audit.body).items;
    };

    it('changes it and keeps the old one in the history', async () => {
      const before = sessionSchema.parse((await owner.get(`${AUTH}/session`)).body).user;
      const name = { firstName: 'Maria', lastName: 'New' };
      await rename({ firstName: ' Maria ', lastName: 'New', email: 'other@example.com' }).expect(
        204,
      );
      const after = sessionSchema.parse((await owner.get(`${AUTH}/session`)).body).user;
      expect(after).toEqual({ ...before, ...name });

      const events = await teamEvents();
      expect(events[0]).toMatchObject({
        actorName: 'Maria New',
        before: { firstName: before.firstName, lastName: before.lastName },
        after: name,
      });
      // Saving the same name again is not a change.
      await rename(name).expect(204);
      expect(await teamEvents()).toHaveLength(events.length);
    });

    it('needs both names and a signed-in device', async () => {
      const refused = await rename({ firstName: ' ', lastName: 'New' }).expect(400);
      expect(refused.body).toMatchObject({ error: { fields: { firstName: 'missing' } } });
      const second = await signIn();
      await owner.post(`${AUTH}/devices/sign-out-others`).expect(204);
      await second.put(`${AUTH}/name`).send({ firstName: 'A', lastName: 'B' }).expect(401);
    });
  });

  describe('password', () => {
    const change = (input: object) => owner.post(`${AUTH}/password`).send(input);

    it('changes it and signs other devices out', async () => {
      const second = await signIn();
      await change({ password: PASSWORD, newPassword: NEW_PASSWORD }).expect(204);
      await owner.get(`${AUTH}/session`).expect(200);
      await second.get(`${AUTH}/session`).expect(401);
      await signIn(PASSWORD, 401);
      await signIn(NEW_PASSWORD);

      await api.openHistory(owner, companyId, NEW_PASSWORD);
      const audit = await owner.get(`/api/v1/companies/${companyId}/audit?entityType=team_member`);
      expect(auditPageSchema.parse(audit.body).items[0]?.after).toEqual({
        email,
        newPassword: true,
      });
      expect(JSON.stringify(audit.body)).not.toContain(NEW_PASSWORD);
    });

    it.each([
      ['a wrong old password', { password: 'wrong password' }, { password: 'wrong_password' }],
      ['a short new one', { newPassword: 'short' }, { newPassword: 'password_too_short' }],
      ['the same one', { newPassword: PASSWORD }, { newPassword: 'same_password' }],
    ])('refuses %s', async (_, input, fields) => {
      const refused = await change({
        password: PASSWORD,
        newPassword: NEW_PASSWORD,
        ...input,
      }).expect(400);
      expect(refused.body).toMatchObject({ error: { fields } });
      await signIn();
    });

    it('needs a code when two-step login is on', async () => {
      const started = await owner.post(`${AUTH}/two-step/start`).send({ password: PASSWORD });
      const { secret } = twoStepSecretSchema.parse(started.body);
      const code = (later: number) => totpCode(secret, stepAt(Date.now()) + later);
      await owner
        .post(`${AUTH}/two-step/confirm`)
        .send({ code: code(-1) })
        .expect(200);

      const input = { password: PASSWORD, newPassword: NEW_PASSWORD };
      const refused = await change(input).expect(401);
      expect(refused.body).toMatchObject({ error: { code: 'code_needed' } });
      await change({ ...input, code: code(0) }).expect(204);
    });
  });
});
