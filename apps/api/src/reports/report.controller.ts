import {
  cancelReasonSchema,
  idSchema,
  newAdjustmentSchema,
  reportQuerySchema,
  type Adjustable,
  type NewAdjustmentInput,
  type Report,
  type ReportQuery,
} from '@armoosa/contracts';
import { REPORT_NAMES, type AdjustableReport, type ReportName } from '@armoosa/domain';
import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { CurrentMember, Requires, type Member } from '../auth/access.js';
import { AdjustmentService } from './adjustment.service.js';
import { ReportService } from './report.service.js';

@Controller('companies/:companyId/reports')
export class ReportController {
  constructor(
    private readonly reports: ReportService,
    private readonly adjustments: AdjustmentService,
  ) {}

  // Before `:name`, because that would also match.
  @Get('run-names')
  @Requires('reports:view')
  runNames(
    @CurrentMember() member: Member,
    @Query({ schema: reportQuerySchema }) query: ReportQuery,
  ): Promise<string[]> {
    return this.reports.runNames(member, query);
  }

  @Get(':name')
  @Requires('reports:view')
  read(
    @CurrentMember() member: Member,
    @Param('name', { schema: z.enum(REPORT_NAMES) }) name: ReportName,
    @Query({ schema: reportQuerySchema }) query: ReportQuery,
  ): Promise<Report> {
    return this.reports.read(member, name, query);
  }

  @Get('adjustable/:report/:id')
  @Requires('reportAdjustments:edit')
  open(
    @CurrentMember() member: Member,
    @Param('report', { schema: z.enum(['trips', 'runs']) }) report: AdjustableReport,
    @Param('id', { schema: idSchema }) id: string,
  ): Promise<Adjustable> {
    return this.adjustments.open(member, report, id);
  }

  @Post('adjustments')
  @Requires('reportAdjustments:edit')
  @HttpCode(HttpStatus.NO_CONTENT)
  add(
    @CurrentMember() member: Member,
    @Body({ schema: newAdjustmentSchema }) input: NewAdjustmentInput,
  ): Promise<void> {
    return this.adjustments.add(member, input);
  }

  @Post('adjustments/:id/reverse')
  @Requires('reportAdjustments:edit')
  @HttpCode(HttpStatus.NO_CONTENT)
  reverse(
    @CurrentMember() member: Member,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: cancelReasonSchema }) { reason }: { reason: string },
  ): Promise<void> {
    return this.adjustments.reverse(member, id, reason);
  }
}
