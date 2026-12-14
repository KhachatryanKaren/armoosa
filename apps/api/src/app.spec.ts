import { healthSchema, readinessSchema } from '@armoosa/contracts';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type { Server } from 'node:http';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppModule } from './app.module.js';
import { env } from './config/env.js';
import { configureApp } from './configure-app.js';
import { DatabaseService } from './database/database.service.js';

// The unit tests never open a real database connection.
const isReachable = vi.fn<() => Promise<boolean>>();

describe('API', () => {
  let app: NestExpressApplication<Server>;

  beforeAll(async () => {
    const testingModule = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(DatabaseService)
      .useValue({ isReachable })
      .compile();
    app = testingModule.createNestApplication<NestExpressApplication<Server>>();
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('reports its health in the shared contract format', async () => {
    const response = await request(app.getHttpServer()).get('/v1/health').expect(200);
    expect(healthSchema.safeParse(response.body).success).toBe(true);
  });

  it.each([
    { reachable: true, status: 200, database: 'up' },
    { reachable: false, status: 503, database: 'down' },
  ])('answers $status when the database is $database', async ({ reachable, status, database }) => {
    isReachable.mockResolvedValueOnce(reachable);

    const response = await request(app.getHttpServer()).get('/v1/health/ready').expect(status);
    expect(readinessSchema.parse(response.body)).toEqual({ database });
  });

  it('sends security headers', async () => {
    const response = await request(app.getHttpServer()).get('/v1/health');
    expect(response.headers['x-content-type-options']).toBe('nosniff');
  });

  it('allows the web app origin and no other', async () => {
    const own = await request(app.getHttpServer()).get('/v1/health').set('Origin', env.WEB_URL);
    const other = await request(app.getHttpServer())
      .get('/v1/health')
      .set('Origin', 'https://example.com');

    expect(own.headers['access-control-allow-origin']).toBe(env.WEB_URL);
    expect(other.headers['access-control-allow-origin']).toBeUndefined();
  });
});
