import type { Params } from 'nestjs-pino';
import { env } from './env.js';

/** Request bodies are never logged: they can contain patient data. */
export const loggerOptions: Params = {
  pinoHttp: {
    level: env.LOG_LEVEL,
    redact: ['req.headers.authorization', 'req.headers.cookie', 'res.headers["set-cookie"]'],
    ...(env.NODE_ENV === 'development' && {
      transport: { target: 'pino-pretty', options: { singleLine: true } },
    }),
  },
};
