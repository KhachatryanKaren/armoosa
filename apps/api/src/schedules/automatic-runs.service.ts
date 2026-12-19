import { addMinutes, toLocal } from '@armoosa/domain';
import { Injectable, Logger } from '@nestjs/common';
import { systemActor } from '../audit/audit.service.js';
import { startDaily } from '../common/daily.js';
import { companyIds, DatabaseService } from '../database/database.service.js';
import { ErrorReports } from '../errors/error-reports.js';
import { ScheduleService } from './schedule.service.js';

const DAY_MINUTES = 24 * 60;
const MINUTE_MS = 60_000;

/** Creates the runs of the next days every night, so nobody has to press "Generate runs". */
@Injectable()
export class AutomaticRunsService {
  private readonly logger = new Logger(AutomaticRunsService.name);

  constructor(
    private readonly database: DatabaseService,
    private readonly schedules: ScheduleService,
    private readonly reports: ErrorReports,
  ) {}

  /** Several servers may do it at the same time: a day is created only once. */
  startDaily(): void {
    startDaily(() => this.run(), { firstAfterMs: MINUTE_MS, afterMidnightMs: 20 * MINUTE_MS });
  }

  /** Never throws. A problem in one company does not stop the others. */
  async run(): Promise<void> {
    try {
      for (const companyId of await companyIds(this.database)) {
        await this.createFor(companyId).catch((error: unknown) => {
          this.reports.failed(`The runs of company ${companyId} could not be created`, error);
        });
      }
    } catch (error) {
      this.reports.failed('The runs could not be created', error);
    }
  }

  private async createFor(companyId: string): Promise<void> {
    const { runDaysAhead, timezone } = await this.database.run({ companyId }, (tx) =>
      tx.companySettings.findUniqueOrThrow({ where: { companyId } }),
    );
    if (runDaysAhead === 0) {
      return;
    }
    const today = new Date(toLocal(new Date(), timezone).day);
    const until = addMinutes(today, runDaysAhead * DAY_MINUTES)
      .toISOString()
      .slice(0, 10);
    const { created } = await this.schedules.createRuns(
      {
        ...systemActor(companyId),
        run: (work) => this.database.run({ companyId }, work),
      },
      until,
      { onlyAutomatic: true },
    );
    if (created > 0) {
      this.logger.log(`Created ${created} runs for company ${companyId} until ${until}`);
    }
  }
}
