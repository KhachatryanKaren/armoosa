import { reportQuerySchema, type Report, type ReportQuery } from '@armoosa/contracts';
import { REPORT_NAMES, type ReportName } from '@armoosa/domain';
import { Controller, Get, Param, Query } from '@nestjs/common';
import { z } from 'zod';
import { CurrentMember, Requires, type Member } from '../auth/access.js';
import { ReportService } from './report.service.js';

@Controller('companies/:companyId/reports')
export class ReportController {
  constructor(private readonly reports: ReportService) {}

  @Get(':name')
  @Requires('reports:view')
  read(
    @CurrentMember() member: Member,
    @Param('name', { schema: z.enum(REPORT_NAMES) }) name: ReportName,
    @Query({ schema: reportQuerySchema }) query: ReportQuery,
  ): Promise<Report> {
    return this.reports.read(member, name, query);
  }
}
