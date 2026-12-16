import { loadRootEnv } from '@armoosa/config/load-root-env';
import { envSchema } from './env-schema.js';

loadRootEnv();

/** Validated settings. The API refuses to start when a value is wrong. */
export const env = envSchema.parse(process.env);
