import { loadRootEnv } from '@armoosa/config/load-root-env';
import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  API_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  WEB_URL: z.url().default('http://localhost:3000'),
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  AUTH_SECRET: z.string().min(32),
  /** 32 bytes in base64. */
  DATA_KEY: z
    .base64()
    .refine((value) => Buffer.from(value, 'base64').length === 32, { message: 'must be 32 bytes' }),
});

loadRootEnv();

/** Validated settings. The API refuses to start when a value is wrong. */
export const env = envSchema.parse(process.env);
