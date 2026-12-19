import {
  idSchema,
  manyResponsibleSchema,
  type Dispatchers,
  type ManyResponsible,
  type Responsible,
} from '@armoosa/contracts';
import { Body, Controller, Get, HttpCode, HttpStatus, Param, Put } from '@nestjs/common';
import { CurrentMember, Requires, RequiresOffice, type Member } from '../auth/access.js';
import { DispatcherService } from './dispatcher.service.js';

@Controller('companies/:companyId')
export class DispatcherController {
  constructor(private readonly dispatchers: DispatcherService) {}

  /** Only names of colleagues, so everybody in the office can read them. */
  @Get('dispatchers')
  @RequiresOffice()
  list(@CurrentMember() member: Member): Promise<Dispatchers> {
    return this.dispatchers.list(member);
  }

  @Get('drivers/:id/dispatchers')
  @Requires('drivers:view')
  ofDriver(
    @CurrentMember() member: Member,
    @Param('id', { schema: idSchema }) id: string,
  ): Promise<Responsible> {
    return this.dispatchers.ofDriver(member, id);
  }

  /** Replaces the people of all these drivers. */
  @Put('dispatchers/drivers')
  @Requires('dispatcherAssignment:edit')
  @HttpCode(HttpStatus.NO_CONTENT)
  setForDrivers(
    @CurrentMember() member: Member,
    @Body({ schema: manyResponsibleSchema }) input: ManyResponsible,
  ): Promise<void> {
    return this.dispatchers.setForDrivers(member, input);
  }

  /** Replaces the people of all these trips. */
  @Put('dispatchers/trips')
  @Requires('dispatcherAssignment:edit')
  @HttpCode(HttpStatus.NO_CONTENT)
  setForTrips(
    @CurrentMember() member: Member,
    @Body({ schema: manyResponsibleSchema }) input: ManyResponsible,
  ): Promise<void> {
    return this.dispatchers.setForTrips(member, input);
  }
}
