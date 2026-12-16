import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app.module.js';
import { SealService } from './audit/seal.service.js';
import { env } from './config/env.js';
import { configureApp } from './configure-app.js';
import { AutomaticRunsService } from './schedules/automatic-runs.service.js';

const app = await NestFactory.create<NestExpressApplication>(AppModule, { bufferLogs: true });
const logger = app.get(Logger);

app.useLogger(logger);
configureApp(app);

await app.listen(env.API_PORT);
app.get(SealService).startDaily();
app.get(AutomaticRunsService).startDaily();
logger.log(`API is listening on port ${env.API_PORT}`);
