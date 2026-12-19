import {
  cancelPlannedSchema,
  createPlannedSchema,
  idSchema,
  updateRunsSchema,
  type CancelledPlanned,
  type CancelPlannedInput,
  type CreatedPlanned,
  type CreatePlannedInput,
  type RunDifference,
  type UpdatedRuns,
  type UpdateRunsInput,
} from '@armoosa/contracts';
import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post } from '@nestjs/common';
import { CurrentMember, Requires, type Member } from '../auth/access.js';
import { RunUpdateService } from './run-update.service.js';
import { ScheduleService } from './schedule.service.js';

@Controller('companies/:companyId/schedules')
export class ScheduleController {
  constructor(
    private readonly schedules: ScheduleService,
    private readonly runUpdates: RunUpdateService,
  ) {}

  @Post('trips')
  @Requires('schedules:edit')
  @HttpCode(HttpStatus.OK)
  createTrips(
    @CurrentMember() member: Member,
    @Body({ schema: createPlannedSchema }) { until }: CreatePlannedInput,
  ): Promise<CreatedPlanned> {
    return this.schedules.createTrips(member, until);
  }

  @Post('runs')
  @Requires('schedules:edit')
  @HttpCode(HttpStatus.OK)
  createRuns(
    @CurrentMember() member: Member,
    @Body({ schema: createPlannedSchema }) { until }: CreatePlannedInput,
  ): Promise<CreatedPlanned> {
    return this.schedules.createRuns(member, until);
  }

  /** Created runs that no longer look like this schedule. */
  @Get('runs/:id/differences')
  @Requires('schedules:edit')
  runDifferences(
    @CurrentMember() member: Member,
    @Param('id', { schema: idSchema }) id: string,
  ): Promise<RunDifference[]> {
    return this.runUpdates.differences(member, id);
  }

  @Post('runs/:id/update')
  @Requires('schedules:edit')
  @HttpCode(HttpStatus.OK)
  updateRuns(
    @CurrentMember() member: Member,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: updateRunsSchema }) { runIds }: UpdateRunsInput,
  ): Promise<UpdatedRuns> {
    return this.runUpdates.update(member, id, runIds);
  }

  @Post('orders/:id/cancel')
  @Requires('schedules:edit')
  @HttpCode(HttpStatus.OK)
  cancelTrips(
    @CurrentMember() member: Member,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: cancelPlannedSchema }) input: CancelPlannedInput,
  ): Promise<CancelledPlanned> {
    return this.schedules.cancelTrips(member, id, input);
  }
}
