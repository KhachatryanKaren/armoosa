import { errorReportSchema, type ErrorReport } from '@armoosa/contracts';
import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Public } from '../auth/access.js';
import { ErrorReports } from './error-reports.js';

const ID = /[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/gi;

@Controller('error-reports')
export class ErrorReportController {
  constructor(private readonly reports: ErrorReports) {}

  /** Open to everybody, because the login page can break too. */
  @Post()
  @Public()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @HttpCode(HttpStatus.NO_CONTENT)
  report(@Body({ schema: errorReportSchema }) { page, ...summary }: ErrorReport): void {
    this.reports.report('website', `The page ${page.replace(ID, ':id')} stopped working`, summary);
  }
}
