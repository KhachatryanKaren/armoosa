import { inContext, type PrismaClient } from '@armoosa/database';
import { startTestDatabase } from '@armoosa/database/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { createServer, type RequestListener } from 'node:http';
import request from 'supertest';
import { AppModule } from './app.module.js';
import { SealService } from './audit/seal.service.js';
import { AutomaticRunsService } from './schedules/automatic-runs.service.js';
import { createSecretToken, hashToken } from './auth/tokens.js';
import { env } from './config/env.js';
import { configureApp } from './configure-app.js';
import { DatabaseService } from './database/database.service.js';
import { EmailService, type EmailContent } from './email/email.service.js';

export const PASSWORD = 'a long test password';

/** What a payer and a rate schedule also need, when a test is not about claims. */
export const NO_CLAIMS = {
  claimType: 'NO_CLAIMS',
  claimPlaceOfService: '41',
  claimPerDay: false,
  claimPlaceLetters: false,
  claimNightModifier: false,
  claimAddresses: true,
  claimTimes: true,
  claimNeedsReferrer: false,
};
/** What an authorization also needs, when a test is not about ambulances. */
export const NO_AMBULANCE = { isOwnNumber: false, ambulanceReason: 'NO_AMBULANCE' };
export const EXACT_RATES = { mileRounding: 'EXACT', waitBlockMinutes: 1 };

/** A signed-in browser. */
export type Browser = ReturnType<typeof request.agent>;

export interface TestApi {
  /** Connected as the table owner, for preparing data. */
  readonly client: PrismaClient;
  /** Everything that would have been sent, oldest first. */
  readonly emails: readonly (EmailContent & { readonly to: string })[];
  browser(): Browser;
  createCompany(slug: string): Promise<{ companyId: string; ownerEmail: string; token: string }>;
  /** Accepts an invitation as a new person and returns their browser. */
  join(token: string, firstName?: string): Promise<Browser>;
  /** Gives the password again, so this browser may read the change history. */
  openHistory(browser: Browser, companyId: string, password?: string): Promise<void>;
  /** What the server does after each midnight. */
  sealHistories(now?: Date): Promise<void>;
  /** The nightly work of the run schedules. */
  createAutomaticRuns(): Promise<void>;
  /** Opens the feed that a page of the website keeps open, or `driver/changes` of a driver. */
  listen(browser: Browser, companyId: string, feed?: string): Promise<Feed>;
  close(): Promise<void>;
}

export interface Feed {
  /** Changes that have arrived until now. */
  changes(): number;
  /** Settles when the server ends the feed. */
  readonly ended: Promise<void>;
}

/** The whole API with a real PostgreSQL in memory. For tests only. */
export async function startTestApi(): Promise<TestApi> {
  const database = await startTestDatabase();
  const { client } = database;
  const service: Pick<DatabaseService, 'run' | 'isReachable'> = {
    run: (context, work) => inContext(client, context, work),
    isReachable: () => Promise.resolve(true),
  };

  const emails: (EmailContent & { to: string })[] = [];
  const emailService: Pick<EmailService, 'mode' | 'send'> = {
    mode: 'test',
    send: (to, content) => {
      emails.push({ to, ...content });
      return Promise.resolve('test');
    },
  };

  const testingModule = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(DatabaseService)
    .useValue(service)
    .overrideProvider(EmailService)
    .useValue(emailService)
    .compile();
  const app = testingModule.createNestApplication<NestExpressApplication>();
  configureApp(app);
  await app.init();

  // Forwards /api/v1 like the web app does, so cookies have the same paths as in a real browser.
  const handle = app.getHttpAdapter().getInstance() as unknown as RequestListener;
  const server = createServer((incoming, outgoing) => {
    incoming.url = incoming.url?.replace(/^\/api/, '');
    handle(incoming, outgoing);
  });
  // Open from the start: otherwise each request opens the server, and waits for it to close.
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  let visitors = 0;
  // Every browser has its own address, because guessing limits are counted per address.
  const browser = () => {
    visitors += 1;
    return request
      .agent(server)
      .set('Origin', env.WEB_URL)
      .set('X-Forwarded-For', `10.0.${visitors >> 8}.${visitors & 255}`);
  };

  return {
    client,
    emails,
    browser,
    async createCompany(slug) {
      const token = createSecretToken();
      const ownerEmail = `owner@${slug}.example.com`;
      const company = await client.company.create({
        data: {
          name: slug,
          slug,
          settings: { create: {} },
          invitations: {
            create: {
              email: ownerEmail,
              firstName: 'Owner',
              lastName: slug,
              role: 'OWNER',
              tokenHash: hashToken(token),
              expiresAt: new Date(Date.now() + 60_000),
            },
          },
        },
      });
      return { companyId: company.id, ownerEmail, token };
    },
    async join(token, firstName = 'Test') {
      const agent = browser();
      await agent
        .post('/api/v1/auth/invitations/accept')
        .send({
          token,
          hasAccount: false,
          firstName,
          lastName: 'Person',
          password: PASSWORD,
        })
        .expect(204);
      return agent;
    },
    async openHistory(agent, companyId, password = PASSWORD) {
      await agent.post(`/api/v1/companies/${companyId}/audit/open`).send({ password }).expect(204);
    },
    sealHistories: (now) => app.get(SealService).run(now),
    createAutomaticRuns: () => app.get(AutomaticRunsService).run(),
    listen: (agent, companyId, feed = 'changes') =>
      new Promise((resolve, reject) => {
        let received = '';
        let end: () => void;
        const ended = new Promise<void>((settle) => (end = settle));
        agent
          .get(`/api/v1/companies/${companyId}/${feed}`)
          .expect(200)
          .buffer(false)
          .parse((response: request.Response) => {
            // The types know only finished answers, but this one is still arriving.
            const stream = response as unknown as NodeJS.ReadableStream;
            stream.on('data', (part: Buffer) => {
              received += part.toString();
              // The server greets each page first, so nothing is missed after this.
              resolve({ changes: () => received.split('event: change').length - 1, ended });
            });
            stream.on('close', () => {
              end();
            });
          })
          .catch(reject);
      }),
    async close() {
      await app.close();
      server.closeAllConnections();
      server.close();
      await database.close();
    },
  };
}
