import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app.module.js';
import { SealService } from './audit/seal.service.js';
import { env } from './config/env.js';
import { configureApp } from './configure-app.js';
import { ErrorReports } from './errors/error-reports.js';
import { AutomaticRunsService } from './schedules/automatic-runs.service.js';

/** Enough for the log and an email. */
const LAST_WORDS_MS = 2_000;

const app = await NestFactory.create<NestExpressApplication>(AppModule, { bufferLogs: true });
const logger = app.get(Logger);

app.useLogger(logger);
// Nobody knows what still works after this, so the hosting has to start the API again.
process.once('uncaughtException', (error) => {
  app.get(ErrorReports).failed('The API stopped', error);
  setTimeout(() => process.exit(1), LAST_WORDS_MS);
});
configureApp(app);

await (env.API_HOST === undefined
  ? app.listen(env.API_PORT)
  : app.listen(env.API_PORT, env.API_HOST));
app.get(SealService).startDaily();
app.get(AutomaticRunsService).startDaily();
logger.log(`API is listening on port ${env.API_PORT}`);
