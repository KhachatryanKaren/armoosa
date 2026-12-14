import { Module } from '@nestjs/common';
import { LoggerModule } from 'nestjs-pino';
import { loggerOptions } from './config/logger.js';
import { HealthController } from './health/health.controller.js';

@Module({
  imports: [LoggerModule.forRoot(loggerOptions)],
  controllers: [HealthController],
})
export class AppModule {}
