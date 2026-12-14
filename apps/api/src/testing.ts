import { inContext, type PrismaClient } from '@armoosa/database';
import { startTestDatabase } from '@armoosa/database/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type { Server } from 'node:http';
import request from 'supertest';
import { AppModule } from './app.module.js';
import { createSecretToken, hashToken } from './auth/tokens.js';
import { env } from './config/env.js';
import { configureApp } from './configure-app.js';
import { DatabaseService } from './database/database.service.js';

export const PASSWORD = 'a long test password';

/** A signed-in browser. */
export type Browser = ReturnType<typeof request.agent>;

export interface TestApi {
  /** Connected as the table owner, for preparing data. */
  readonly client: PrismaClient;
  browser(): Browser;
  createCompany(slug: string): Promise<{ companyId: string; ownerEmail: string; token: string }>;
  /** Accepts an invitation as a new person and returns their browser. */
  join(token: string): Promise<Browser>;
  close(): Promise<void>;
}

/** The whole API with a real PostgreSQL in memory. For tests only. */
export async function startTestApi(): Promise<TestApi> {
  const database = await startTestDatabase();
  const { client } = database;
  const service: Pick<DatabaseService, 'run' | 'isReachable'> = {
    run: (context, work) => inContext(client, context, work),
    isReachable: () => Promise.resolve(true),
  };

  const testingModule = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(DatabaseService)
    .useValue(service)
    .compile();
  const app = testingModule.createNestApplication<NestExpressApplication<Server>>();
  configureApp(app);
  await app.init();

  // The tests call the API directly, so the cookie paths of the web app are made wider.
  const server = app.getHttpServer();
  const widenCookiePaths = (agent: Browser): Browser =>
    agent.set('Origin', env.WEB_URL).set('X-Test-Cookies', '1');
  app.enableShutdownHooks();

  const browser = () => widenCookiePaths(request.agent(server));

  return {
    client,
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
    async join(token) {
      const agent = browser();
      await agent
        .post('/v1/auth/invitations/accept')
        .send({ token, hasAccount: false, firstName: 'Test', lastName: 'Person', password: PASSWORD })
        .expect(204);
      return agent;
    },
    async close() {
      await app.close();
      await database.close();
    },
  };
}
