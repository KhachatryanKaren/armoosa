import { z } from 'zod';

/** For trying the production mode on the own computer. */
const OWN_COMPUTER = ['localhost', '127.0.0.1'];

const isProtected = (address: string): boolean => {
  const { protocol, hostname } = new URL(address);
  return protocol === 'https:' || OWN_COMPUTER.includes(hostname);
};

export const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
    API_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    /** The network address on which the API listens. */
    API_HOST: z.string().min(1).optional(),
    WEB_URL: z.url().default('http://localhost:3000'),
    DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
    AUTH_SECRET: z.string().min(32),
    /** 32 bytes in base64. */
    DATA_KEY: z.base64().refine((value) => Buffer.from(value, 'base64').length === 32, {
      message: 'must be 32 bytes',
    }),
    /** Gets an email when something in the app breaks. */
    OPERATOR_EMAIL: z.union([z.email(), z.literal('').transform(() => undefined)]).optional(),
  })
  .refine(({ NODE_ENV, WEB_URL }) => NODE_ENV !== 'production' || isProtected(WEB_URL), {
    path: ['WEB_URL'],
    message: 'must start with https:// in production, or the login does not work',
  })
  .transform(({ API_HOST, ...values }) => ({
    ...values,
    // In production only the web server on the same machine may reach the API directly.
    API_HOST: API_HOST ?? (values.NODE_ENV === 'production' ? '127.0.0.1' : undefined),
  }));

export type Env = z.infer<typeof envSchema>;
