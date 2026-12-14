import { loadRootEnv } from '@armoosa/config/load-root-env';
import { defineConfig } from 'prisma/config';

loadRootEnv();

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  // Migrations need the direct link. It is not required for generating the client.
  datasource: { url: process.env.DIRECT_URL ?? '' },
});
