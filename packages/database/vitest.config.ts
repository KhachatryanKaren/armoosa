import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Starting the in-memory database takes a few seconds.
  test: { include: ['src/**/*.spec.ts'], hookTimeout: 60_000, testTimeout: 20_000 },
});
