import {
  cancelPlannedSchema,
  createPlannedSchema,
  idSchema,
  type CancelledPlanned,
  type CancelPlannedInput,
  type CreatedPlanned,
  type CreatePlannedInput,
} from '@armoosa/contracts';
import { Body, Controller, HttpCode, HttpStatus, Param, Post } from '@nestjs/common';
import { CurrentMember, Requires, type Member } from '../auth/access.js';
import { ScheduleService } from './schedule.service.js';

@Controller('companies/:companyId/schedules')
export class ScheduleController {
  constructor(private readonly schedules: ScheduleService) {}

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
