import { NestFactory } from '@nestjs/core';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app.module.js';
import { env } from './config/env.js';
import { configureApp } from './configure-app.js';

const app = await NestFactory.create(AppModule, { bufferLogs: true });
const logger = app.get(Logger);

app.useLogger(logger);
configureApp(app);

await app.listen(env.API_PORT);
logger.log(`API is listening on port ${env.API_PORT}`);
