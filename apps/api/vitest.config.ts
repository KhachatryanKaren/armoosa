import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['src/**/*.spec.ts'],
    // Starting the in-memory database takes a few seconds.
    hookTimeout: 60_000,
    testTimeout: 20_000,
    env: {
      NODE_ENV: 'test',
      LOG_LEVEL: 'silent',
      OPERATOR_EMAIL: 'operator@example.com',
      // Not a real server: unit tests must never reach the shared database.
      DATABASE_URL: 'postgresql://test:test@localhost:1/test',
      AUTH_SECRET: 'only-for-tests-only-for-tests-only-for-tests',
      DATA_KEY: Buffer.alloc(32, 1).toString('base64'),
    },
  },
});
