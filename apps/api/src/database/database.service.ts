import { createDatabaseClient, type PrismaClient } from '@armoosa/database';
import { Injectable, Logger, type OnApplicationShutdown } from '@nestjs/common';
import { env } from '../config/env.js';

/** Owns the database connection of the API. */
@Injectable()
export class DatabaseService implements OnApplicationShutdown {
  private readonly logger = new Logger(DatabaseService.name);

  readonly client: PrismaClient = createDatabaseClient(env.DATABASE_URL);

  async isReachable(): Promise<boolean> {
    try {
      await this.client.$queryRaw`SELECT 1`;
      return true;
    } catch (error) {
      // Only the error type is logged: driver messages can contain connection details.
      this.logger.error(
        `Database is not reachable (${error instanceof Error ? error.name : 'unknown'})`,
      );
      return false;
    }
  }

  async onApplicationShutdown(): Promise<void> {
    await this.client.$disconnect();
  }
}
