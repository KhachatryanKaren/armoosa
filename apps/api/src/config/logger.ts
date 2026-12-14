import type { Params } from 'nestjs-pino';
import { env } from './env.js';

/** Request bodies and search texts are never logged: they can contain patient data. */
export const loggerOptions: Params = {
  pinoHttp: {
    level: env.LOG_LEVEL,
    redact: ['req.headers.authorization', 'req.headers.cookie', 'res.headers["set-cookie"]'],
    serializers: {
      req: ({ id, method, url }: { id: unknown; method: string; url: string }) => ({
        id,
        method,
        url: url.split('?')[0],
      }),
    },
    ...(env.NODE_ENV === 'development' && {
      transport: { target: 'pino-pretty', options: { singleLine: true } },
    }),
  },
};
