import {
  createDatabaseClient,
  inContext,
  type DatabaseContext,
  type PrismaClient,
  type Transaction,
} from '@armoosa/database';
import { hasOwnRights } from '@armoosa/database/api-login';
import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { env } from '../config/env.js';

/**
 * Owns the database connection of the API.
 * The client stays private: every query must go through `run`, where row-level security is on.
 */
@Injectable()
export class DatabaseService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(DatabaseService.name);

  protected readonly client: PrismaClient = createDatabaseClient(env.DATABASE_URL);

  /** Does not wait: the API also starts while the database is asleep. */
  onApplicationBootstrap(): void {
    void hasOwnRights(this.client).then(
      (isOwner) => {
        if (isOwner) {
          this.logger.warn(
            'The API is connected as the owner of the database. Run `pnpm run db:login`',
          );
        }
      },
      // The health check tells about a database that does not answer.
      () => undefined,
    );
  }

  /** One transaction that can only reach the rows of this context. */
  run<T>(context: DatabaseContext, work: (tx: Transaction) => Promise<T>): Promise<T> {
    return inContext(this.client, context, work);
  }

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

/** Only for the daily work, which no person starts. It reads the rest inside each company. */
export async function companyIds(database: Pick<DatabaseService, 'run'>): Promise<string[]> {
  const rows = await database.run(
    {},
    (tx) => tx.$queryRaw<{ id: string }[]>`SELECT "company_ids_to_seal"() AS "id"`,
  );
  return rows.map(({ id }) => id);
}
