import type { INestApplication } from '@nestjs/common';
import helmet from 'helmet';
import { env } from './config/env.js';

/** Settings shared by the running API and the tests. */
export function configureApp(app: INestApplication): void {
  app.setGlobalPrefix('v1');
  app.use(helmet());
  app.enableCors({ origin: [env.WEB_URL], credentials: true });
  app.enableShutdownHooks();
}
