import { twoStepSecretSchema } from '@armoosa/contracts';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { PASSWORD, startTestApi, type Browser, type TestApi } from '../testing.js';
import { hashToken, signAccessToken, signResetToken } from './tokens.js';
import { stepAt, totpCode } from './totp.js';

const AUTH = '/api/v1/auth';
const NEW_PASSWORD = 'another long password';

describe('forgotten password', () => {
  let api: TestApi;
  let owner: Browser;
  let email: string;
  let companyNumber = 0;

  beforeAll(async () => {
    api = await startTestApi();
  });
  afterAll(() => api.close());

  beforeEach(async () => {
    companyNumber += 1;
    const company = await api.createCompany(`reset-${companyNumber}`);
    email = company.ownerEmail;
    owner = await api.join(company.token);
  });

  const forgot = (address = email) =>
    api.browser().post(`${AUTH}/forgot-password`).send({ email: address });
  const links = () =>
    api.emails.flatMap(({ to, button }) => (to === email && button ? [button.url] : []));

  /** The email leaves after the answer, so a test waits for it. */
  async function askForLink(): Promise<string> {
    const before = links().length;
    await forgot().expect(200);
    await vi.waitFor(() => expect(links()).toHaveLength(before + 1));
    const url = new URL(links().at(-1) ?? '');
    expect(url.pathname).toBe('/reset-password');
    return url.hash.slice(1);
  }

  const reset = (token: string, change: object = {}) =>
    api
      .browser()
      .post(`${AUTH}/reset-password`)
      .send({ token, newPassword: NEW_PASSWORD, ...change });
  const signIn = (password: string) =>
    api.browser().post(`${AUTH}/login`).send({ email, password });

  it('replaces the password and signs every device out', async () => {
    await reset(await askForLink()).expect(204);
    await owner.get(`${AUTH}/session`).expect(401);
    await signIn(PASSWORD).expect(401);
    await signIn(NEW_PASSWORD).expect(204);
    expect(api.emails.at(-1)).toMatchObject({ to: email, subject: 'Your password was changed' });
  });

  it('works once, and an older link stops as well', async () => {
    const older = await askForLink();
    const token = await askForLink();
    await reset(token).expect(204);
    for (const used of [token, older]) {
      const refused = await reset(used, { newPassword: 'a third long password' }).expect(404);
      expect(refused.body).toMatchObject({ error: { code: 'invalid_reset' } });
    }
    await signIn(NEW_PASSWORD).expect(204);
  });

  it('answers the same for an unknown address and sends nothing', async () => {
    const before = api.emails.length;
    const unknown = await forgot('nobody@example.com').expect(200);
    const token = await askForLink();
    expect(token).not.toBe('');
    expect(unknown.body).toEqual((await forgot().expect(200)).body);
    expect(api.emails.slice(before).every(({ to }) => to === email)).toBe(true);
  });

  it('sends only a few emails per hour to one address', async () => {
    const before = links().length;
    for (let attempt = 0; attempt < 6; attempt += 1) {
      await forgot().expect(200);
    }
    await vi.waitFor(() => expect(links()).toHaveLength(before + 3));
  });

  it('does not accept other tokens, and is no access token itself', async () => {
    const user = await api.client.user.findUniqueOrThrow({ where: { email } });
    const access = await signAccessToken({ userId: user.id, sessionId: user.id });
    await reset(access).expect(404);
    await reset('x'.repeat(40)).expect(404);

    const token = await signResetToken({
      userId: user.id,
      oldPassword: hashToken(user.passwordHash),
    });
    await api.browser().get(`${AUTH}/session`).set('Authorization', `Bearer ${token}`).expect(401);
  });

  it('refuses a short password and a disabled person', async () => {
    const token = await askForLink();
    await reset(token, { newPassword: 'short' }).expect(400);
    await api.client.user.update({ where: { email }, data: { disabledAt: new Date() } });
    await reset(token).expect(404);
  });

  it('still needs the code of two-step login', async () => {
    const started = await owner.post(`${AUTH}/two-step/start`).send({ password: PASSWORD });
    const { secret } = twoStepSecretSchema.parse(started.body);
    const code = (later: number) => totpCode(secret, stepAt(Date.now()) + later);
    await owner
      .post(`${AUTH}/two-step/confirm`)
      .send({ code: code(-1) })
      .expect(200);

    const token = await askForLink();
    const refused = await reset(token).expect(401);
    expect(refused.body).toMatchObject({ error: { code: 'code_needed' } });
    await reset(token, { code: '000000' }).expect(400);
    await reset(token, { code: code(0) }).expect(204);
  });
});
