import {
  idSchema,
  responsibleSchema,
  type Dispatchers,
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

  @Put('drivers/:id/dispatchers')
  @Requires('dispatcherAssignment:edit')
  @HttpCode(HttpStatus.NO_CONTENT)
  setForDriver(
    @CurrentMember() member: Member,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: responsibleSchema }) input: Responsible,
  ): Promise<void> {
    return this.dispatchers.setForDriver(member, id, input);
  }

  @Put('trips/:id/dispatchers')
  @Requires('dispatcherAssignment:edit')
  @HttpCode(HttpStatus.NO_CONTENT)
  setForTrip(
    @CurrentMember() member: Member,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: responsibleSchema }) input: Responsible,
  ): Promise<void> {
    return this.dispatchers.setForTrip(member, id, input);
  }
}
