import {
  changeRunsSchema,
  recordQuerySchema,
  type ChangedRuns,
  type ChangeRunsInput,
  type RecordQuery,
  type RunGroup,
} from '@armoosa/contracts';
import { Body, Controller, Get, HttpCode, HttpStatus, Post, Query } from '@nestjs/common';
import { CurrentMember, Requires, type Member } from '../auth/access.js';
import { RunService } from './run.service.js';

@Controller('companies/:companyId/runs')
export class RunController {
  constructor(private readonly runs: RunService) {}

  /** The runs that come from schedules, one row for each schedule. */
  @Get('groups')
  @Requires('runs:view')
  groups(
    @CurrentMember() member: Member,
    @Query({ schema: recordQuerySchema }) query: RecordQuery,
  ): Promise<RunGroup[]> {
    return this.runs.groups(member, query);
  }

  @Post('many')
  @Requires('runs:edit')
  @HttpCode(HttpStatus.OK)
  changeMany(
    @CurrentMember() member: Member,
    @Body({ schema: changeRunsSchema }) input: ChangeRunsInput,
  ): Promise<ChangedRuns> {
    return this.runs.changeMany(member, input);
  }
}
