import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['src/**/*.spec.ts'],
    env: {
      NODE_ENV: 'test',
      LOG_LEVEL: 'silent',
      // Not a real server: unit tests must never reach the shared database.
      DATABASE_URL: 'postgresql://test:test@localhost:1/test',
    },
  },
});
