import {
  auditPageSchema,
  companySettingsSchema,
  recoveryCodesSchema,
  sessionSchema,
  teamSchema,
  twoStepSchema,
  twoStepSecretSchema,
} from '@armoosa/contracts';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { resetLogin } from '../cli/reset-login.js';
import { PASSWORD, startTestApi, type Browser, type TestApi } from '../testing.js';
import { stepAt, totpCode } from './totp.js';

const AUTH = '/api/v1/auth';
const WRONG = '000000';

describe('two-step login', () => {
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
    const company = await api.createCompany(`two-step-${companyNumber}`);
    ({ companyId, ownerEmail: email } = company);
    owner = await api.join(company.token);
  });

  async function start(browser = owner): Promise<string> {
    const body = await answer(
      browser.post(`${AUTH}/two-step/start`).send({ password: PASSWORD }).expect(200),
    );
    return twoStepSecretSchema.parse(body).secret;
  }

  /** A code of the app. Each can be used once, so a test asks for the next ones. */
  const codeOf = (secret: string, later = 0) => totpCode(secret, stepAt(Date.now()) + later);

  /** The oldest code that still works is too old when the next step starts before the answer. */
  async function awayFromNextStep(): Promise<void> {
    const left = 30_000 - (Date.now() % 30_000);
    if (left < 1000) {
      await new Promise((resolve) => setTimeout(resolve, left));
    }
  }

  async function turnOn(browser = owner): Promise<{ secret: string; codes: string[] }> {
    const secret = await start(browser);
    await awayFromNextStep();
    const body = await answer(
      browser
        .post(`${AUTH}/two-step/confirm`)
        .send({ code: codeOf(secret, -1) })
        .expect(200),
    );
    return { secret, codes: recoveryCodesSchema.parse(body).codes };
  }

  /** Every attempt comes from another address, like the guesses of an attacker. */
  const signIn = (code?: string, browser = api.browser()) =>
    browser.post(`${AUTH}/login`).send({ email, password: PASSWORD, ...(code && { code }) });

  const answer = async (request: PromiseLike<{ body: unknown }>): Promise<unknown> =>
    (await request).body;
  const problem = (code: string) => ({ error: { code } });
  const invite = async (person: object) => {
    const body = await answer(
      owner
        .post(path('team/invitations'))
        .send({ firstName: 'New', lastName: 'Person', permissions: [], ...person })
        .expect(201),
    );
    return api.join((body as { token: string }).token);
  };
  const state = async () =>
    twoStepSchema.parse((await owner.get(`${AUTH}/two-step`).expect(200)).body);

  it('changes nothing until the first code is confirmed', async () => {
    const secret = await start();
    expect(await state()).toEqual({ isOn: false, recoveryCodesLeft: 0 });
    await signIn().expect(204);

    const refused = await owner.post(`${AUTH}/two-step/confirm`).send({ code: WRONG }).expect(400);
    expect(refused.body).toMatchObject(problem('wrong_code'));
    expect((await state()).isOn).toBe(false);

    await owner
      .post(`${AUTH}/two-step/confirm`)
      .send({ code: codeOf(secret) })
      .expect(200);
    expect(await state()).toEqual({ isOn: true, recoveryCodesLeft: 10 });
  });

  it('needs the password to start, and starts only once', async () => {
    const refused = await owner
      .post(`${AUTH}/two-step/start`)
      .send({ password: 'wrong password' })
      .expect(400);
    expect(refused.body).toMatchObject({ error: { fields: { password: 'wrong_password' } } });
    await api.browser().get(`${AUTH}/two-step`).expect(401);

    await turnOn();
    const again = await owner
      .post(`${AUTH}/two-step/start`)
      .send({ password: PASSWORD })
      .expect(409);
    expect(again.body).toMatchObject(problem('two_step_on'));
  });

  it('asks for a code only after the right password', async () => {
    const { secret } = await turnOn();
    const wrong = await api
      .browser()
      .post(`${AUTH}/login`)
      .send({ email, password: 'wrong password' })
      .expect(401);
    expect(wrong.body).toMatchObject(problem('wrong_login'));

    const asked = await signIn().expect(401);
    expect(asked.body).toMatchObject(problem('code_needed'));
    expect(asked.headers['set-cookie']).toBeUndefined();

    const browser = api.browser();
    const code = codeOf(secret);
    await signIn(`${code.slice(0, 3)} ${code.slice(3)}`, browser).expect(204);
    const session = sessionSchema.parse((await browser.get(`${AUTH}/session`).expect(200)).body);
    expect(session.user.twoStep).toBe(true);
  });

  it('asks the phone app for a code as well', async () => {
    const { secret } = await turnOn();
    const app = (code?: string) =>
      api.browser().post(`${AUTH}/app/login`).send({ email, password: PASSWORD, code });
    expect((await app().expect(401)).body).toMatchObject(problem('code_needed'));
    const body = await answer(app(codeOf(secret)).expect(200));
    expect(body).toHaveProperty('accessToken');
  });

  it('accepts each code once', async () => {
    const { secret } = await turnOn();
    const code = codeOf(secret);
    await signIn(code).expect(204);
    expect((await signIn(code).expect(400)).body).toMatchObject(problem('wrong_code'));
  });

  it('accepts each recovery code once', async () => {
    const { codes } = await turnOn();
    expect(new Set(codes).size).toBe(10);
    const [first = ''] = codes;
    expect(first).toMatch(/^([A-Z2-7]{4}-){3}[A-Z2-7]{4}$/);

    await signIn(first.toLowerCase()).expect(204);
    await signIn(first).expect(400);
    expect((await state()).recoveryCodesLeft).toBe(9);
  });

  it('blocks the codes after five wrong ones, from any address', async () => {
    const { secret, codes } = await turnOn();
    for (let attempt = 0; attempt < 5; attempt += 1) {
      await signIn(WRONG).expect(400);
    }
    for (const code of [codeOf(secret), codes[0]]) {
      expect((await signIn(code).expect(403)).body).toMatchObject(problem('code_blocked'));
    }
    await api.client.twoStep.updateMany({
      where: { user: { email } },
      data: { blockedUntil: new Date(Date.now() - 1000) },
    });
    await signIn(codeOf(secret)).expect(204);
  });

  it('counts codes that are sent at the same moment', async () => {
    await turnOn();
    const answers = await Promise.all(Array.from({ length: 8 }, () => signIn(WRONG)));
    const count = (status: number) => answers.filter((answer) => answer.status === status).length;
    expect([count(400), count(403)]).toEqual([5, 3]);
  });

  it('signs other devices out when it is turned on', async () => {
    const other = api.browser();
    await signIn(undefined, other).expect(204);
    await turnOn();
    await other.post(`${AUTH}/refresh`).expect(401);
    await other.get(path('team')).expect(401);
    await owner.get(path('team')).expect(200);
  });

  it('needs the password and a code to turn it off', async () => {
    const { secret, codes } = await turnOn();
    const off = (proof: object) => owner.post(`${AUTH}/two-step/off`).send(proof);
    await off({ password: PASSWORD }).expect(400);
    await off({ password: PASSWORD, code: WRONG }).expect(400);
    await off({ password: 'wrong password', code: codeOf(secret) }).expect(400);
    expect((await state()).isOn).toBe(true);

    // With a lost phone a recovery code is enough.
    await off({ password: PASSWORD, code: codes[0] }).expect(204);
    expect(await state()).toEqual({ isOn: false, recoveryCodesLeft: 0 });
    await signIn().expect(204);
  });

  it('replaces the recovery codes', async () => {
    const { secret, codes } = await turnOn();
    const body = await answer(
      owner
        .post(`${AUTH}/two-step/recovery-codes`)
        .send({ password: PASSWORD, code: codeOf(secret) })
        .expect(200),
    );
    await signIn(codes[0]).expect(400);
    await signIn(recoveryCodesSchema.parse(body).codes[0]).expect(204);
  });

  it('stores no secret in readable form', async () => {
    const { secret, codes } = await turnOn();
    const saved = await api.client.user.findUniqueOrThrow({
      where: { email },
      include: { twoStep: true, recoveryCodes: true },
    });
    const text = JSON.stringify(saved);
    expect(text).not.toContain(secret);
    expect(codes.some((code) => text.includes(code.replaceAll('-', '')))).toBe(false);
  });

  it('is part of the history and the team list, without secrets', async () => {
    const { secret } = await turnOn();
    const open = (proof: object) => owner.post(path('audit/open')).send(proof);
    const refused = await open({ password: PASSWORD }).expect(401);
    expect(refused.body).toMatchObject(problem('code_needed'));
    await open({ password: PASSWORD, code: codeOf(secret) }).expect(204);
    const audit = await owner.get(path('audit?entityType=team_member')).expect(200);
    expect(auditPageSchema.parse(audit.body).items[0]).toMatchObject({
      action: 'UPDATE',
      before: { twoStep: false },
      after: { twoStep: true },
    });
    expect(JSON.stringify(audit.body)).not.toContain(secret);
    const { members } = teamSchema.parse((await owner.get(path('team')).expect(200)).body);
    expect(members[0]?.twoStep).toBe(true);
  });

  it('is needed to join another company', async () => {
    const { secret } = await turnOn();
    const other = await api.createCompany(`two-step-other-${companyNumber}`);
    await api.client.invitation.updateMany({
      where: { companyId: other.companyId },
      data: { email },
    });
    const accept = (code?: string) =>
      api
        .browser()
        .post(`${AUTH}/invitations/accept`)
        .send({ token: other.token, hasAccount: true, password: PASSWORD, code });
    expect((await accept().expect(401)).body).toMatchObject(problem('code_needed'));
    await accept(codeOf(secret)).expect(204);
  });

  describe('as a rule of the company', () => {
    const require = async (twoStepRequired: boolean) => {
      const saved = companySettingsSchema.parse((await owner.get(path('settings'))).body);
      return owner.put(path('settings')).send({ ...saved, twoStepRequired });
    };

    it('starts with the person who makes it', async () => {
      const refused = await require(true);
      expect(refused.status).toBe(400);
      expect(refused.body).toMatchObject({
        error: { fields: { twoStepRequired: 'two_step_first' } },
      });
      await turnOn();
      expect((await require(true)).status).toBe(200);
      await owner.get(path('team')).expect(200);
    });

    it('closes the company to office people without it, and not to drivers', async () => {
      await turnOn();
      const driver = await api.client.driver.create({
        data: {
          companyId,
          firstName: 'Boris',
          lastName: 'Driver',
          urgentButton: false,
          status: 'ACTIVE',
        },
      });
      const office = await invite({
        email: `office@${companyId}.com`,
        role: 'EMPLOYEE',
        permissions: ['team:view'],
        driverId: null,
      });
      const road = await invite({
        email: `road@${companyId}.com`,
        role: 'DRIVER',
        driverId: driver.id,
      });
      await office.get(path('team')).expect(200);

      await require(true);
      const refused = await office.get(path('team')).expect(403);
      expect(refused.body).toMatchObject(problem('two_step_needed'));
      const session = sessionSchema.parse((await office.get(`${AUTH}/session`).expect(200)).body);
      expect(session.companies[0]?.twoStepRequired).toBe(true);
      await road.get(path('driver/work')).expect(200);
    });
  });

  describe('of a person who lost the phone and the recovery codes', () => {
    const workerEmail = () => `worker@${companyId}.com`;
    const invitePerson = (role: string, permissions: string[] = []) =>
      invite({ email: workerEmail(), role, permissions, driverId: null });
    const signInWorker = (code?: string) =>
      api.browser().post(`${AUTH}/login`).send({ email: workerEmail(), password: PASSWORD, code });
    const memberId = async (person: string) => {
      const { id } = await api.client.membership.findFirstOrThrow({
        where: { companyId, user: { email: person } },
      });
      return id;
    };
    const reset = async (proof: object, browser = owner, person = workerEmail()) =>
      browser.post(path(`team/${await memberId(person)}/two-step/reset`)).send(proof);
    const usesTwoStep = async () =>
      (await api.client.user.findUniqueOrThrow({ where: { email: workerEmail() } })).twoStepAt !==
      null;

    it('can be turned off by an owner, with their own password', async () => {
      const worker = await invitePerson('EMPLOYEE', ['team:view']);
      const { codes } = await turnOn(worker);
      const wrong = await reset({ password: 'wrong password' });
      expect(wrong.status).toBe(400);
      expect(wrong.body).toMatchObject(problem('wrong_password'));
      expect(await usesTwoStep()).toBe(true);
      await worker.get(path('team')).expect(200);

      expect((await reset({ password: PASSWORD })).status).toBe(204);
      await worker.get(path('team')).expect(401);
      await worker.post(`${AUTH}/refresh`).expect(401);
      await owner.get(path('team')).expect(200);
      await signInWorker().expect(204);
      const saved = await api.client.user.findUniqueOrThrow({
        where: { email: workerEmail() },
        include: { twoStep: true, recoveryCodes: true },
      });
      expect([codes.length, saved.twoStep, saved.recoveryCodes]).toEqual([10, null, []]);

      expect(api.emails.findLast(({ to }) => to === workerEmail())).toMatchObject({
        subject: 'Your two-step login was turned off',
      });
      const event = await api.client.auditEvent.findFirstOrThrow({
        where: { companyId, entityType: 'team_member' },
        orderBy: { id: 'desc' },
      });
      expect(event).toMatchObject({
        actorName: 'Test Person',
        before: { email: workerEmail(), twoStep: true },
        after: { email: workerEmail(), twoStep: false, signedOut: true },
      });

      const again = await reset({ password: PASSWORD });
      expect(again.status).toBe(409);
      expect(again.body).toMatchObject(problem('two_step_off'));
    });

    it('needs the code of an owner who uses two-step login', async () => {
      await turnOn(await invitePerson('EMPLOYEE'));
      const { secret } = await turnOn();
      const refused = await reset({ password: PASSWORD });
      expect(refused.body).toMatchObject(problem('code_needed'));
      expect(await usesTwoStep()).toBe(true);
      expect((await reset({ password: PASSWORD, code: codeOf(secret) })).status).toBe(204);
    });

    it('is closed to everybody who is not an owner, and for owners', async () => {
      const admin = await invitePerson('ADMIN', ['team:view', 'team:edit']);
      const other = `other@${companyId}.com`;
      const worker = await invite({ email: other, role: 'EMPLOYEE', driverId: null });
      await turnOn(worker);
      expect((await reset({ password: PASSWORD }, admin, other)).status).toBe(403);
      await turnOn();
      expect((await reset({ password: PASSWORD }, admin, email)).status).toBe(403);
      await signIn().expect(401);

      const stranger = await api.createCompany(`two-step-stranger-${companyNumber}`);
      const browser = await api.join(stranger.token);
      await browser
        .post(
          `/api/v1/companies/${stranger.companyId}/team/${await memberId(other)}/two-step/reset`,
        )
        .send({ password: PASSWORD })
        .expect(404);
    });

    it('stays on when the login opens another company too, except from the server', async () => {
      const worker = await invitePerson('EMPLOYEE');
      const second = await api.createCompany(`two-step-second-${companyNumber}`);
      await api.client.invitation.updateMany({
        where: { companyId: second.companyId },
        data: { email: workerEmail() },
      });
      await worker
        .post(`${AUTH}/invitations/accept`)
        .send({ token: second.token, hasAccount: true, password: PASSWORD })
        .expect(204);
      await turnOn(worker);
      const events = () => api.client.auditEvent.count({ where: { companyId } });
      const before = await events();
      const refused = await reset({ password: PASSWORD });
      expect(refused.status).toBe(409);
      expect(refused.body).toMatchObject(problem('login_shared'));
      expect(await usesTwoStep()).toBe(true);
      expect(await events()).toBe(before);

      expect(await resetLogin(api.client, workerEmail())).toBe('done');
      await worker.post(`${AUTH}/refresh`).expect(401);
      await signInWorker().expect(204);
      for (const id of [companyId, second.companyId]) {
        const event = await api.client.auditEvent.findFirstOrThrow({
          where: { companyId: id, entityType: 'team_member' },
          orderBy: { id: 'desc' },
        });
        expect(event).toMatchObject({ actorName: 'Armoosa', after: { twoStep: false } });
      }
      expect(await resetLogin(api.client, workerEmail())).toBe('already_off');
      expect(await resetLogin(api.client, 'nobody@example.com')).toBe('unknown');
    });
  });
});
