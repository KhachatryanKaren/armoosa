import type { Health, Readiness } from '@armoosa/contracts';
import { Controller, Get, HttpStatus, Res } from '@nestjs/common';
import type { Response } from 'express';
import { Public } from '../auth/access.js';
import { DatabaseService } from '../database/database.service.js';

@Public()
@Controller('health')
export class HealthController {
  constructor(private readonly database: DatabaseService) {}

  @Get()
  check(): Health {
    return { status: 'ok', time: new Date().toISOString() };
  }

  /** Answers 503 when the database is down, so a hosting platform can stop sending traffic. */
  @Get('ready')
  async ready(@Res({ passthrough: true }) response: Response): Promise<Readiness> {
    const reachable = await this.database.isReachable();
    response.status(reachable ? HttpStatus.OK : HttpStatus.SERVICE_UNAVAILABLE);
    return { database: reachable ? 'up' : 'down' };
  }
}
