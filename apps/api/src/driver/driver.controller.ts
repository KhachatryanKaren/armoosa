import {
  driverStepSchema,
  idSchema,
  inspectVehicleSchema,
  readRunSchema,
  savePositionsSchema,
  finishShiftSchema,
  shiftStepSchema,
  type DriverStepInput,
  type DriverWork,
  type InspectVehicleInput,
  type ReadRunInput,
  type SavePositionsInput,
  type FinishShiftInput,
  type ShiftStepInput,
} from '@armoosa/contracts';
import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post } from '@nestjs/common';
import { CurrentDriver, CurrentMember, RequiresDriver, type Member } from '../auth/access.js';
import { QuietChange } from '../changes/change.interceptor.js';
import { DriverService } from './driver.service.js';

/** Everything the driver app can do. A driver sees and changes only their own runs. */
@Controller('companies/:companyId/driver')
@RequiresDriver()
export class DriverController {
  constructor(private readonly driver: DriverService) {}

  @Get('work')
  work(@CurrentMember() member: Member, @CurrentDriver() driverId: string): Promise<DriverWork> {
    return this.driver.work(member, driverId);
  }

  @Post('runs/:id/read')
  @HttpCode(HttpStatus.NO_CONTENT)
  read(
    @CurrentMember() member: Member,
    @CurrentDriver() driverId: string,
    @Param('id', { schema: idSchema }) runId: string,
    @Body({ schema: readRunSchema }) input: ReadRunInput,
  ): Promise<void> {
    return this.driver.readRun(member, driverId, runId, input);
  }

  @Post('runs/:id/start')
  @HttpCode(HttpStatus.NO_CONTENT)
  start(
    @CurrentMember() member: Member,
    @CurrentDriver() driverId: string,
    @Param('id', { schema: idSchema }) runId: string,
    @Body({ schema: shiftStepSchema }) input: ShiftStepInput,
  ): Promise<void> {
    return this.driver.startShift(member, driverId, runId, input);
  }

  @Post('runs/:id/finish')
  @HttpCode(HttpStatus.NO_CONTENT)
  finish(
    @CurrentMember() member: Member,
    @CurrentDriver() driverId: string,
    @Param('id', { schema: idSchema }) runId: string,
    @Body({ schema: finishShiftSchema }) input: FinishShiftInput,
  ): Promise<void> {
    return this.driver.finishShift(member, driverId, runId, input);
  }

  @Post('runs/:id/inspection')
  @HttpCode(HttpStatus.NO_CONTENT)
  inspect(
    @CurrentMember() member: Member,
    @CurrentDriver() driverId: string,
    @Param('id', { schema: idSchema }) runId: string,
    @Body({ schema: inspectVehicleSchema }) input: InspectVehicleInput,
  ): Promise<void> {
    return this.driver.inspect(member, driverId, runId, input);
  }

  @Post('runs/:id/positions')
  @QuietChange()
  @HttpCode(HttpStatus.NO_CONTENT)
  savePositions(
    @CurrentMember() member: Member,
    @CurrentDriver() driverId: string,
    @Param('id', { schema: idSchema }) runId: string,
    @Body({ schema: savePositionsSchema }) input: SavePositionsInput,
  ): Promise<void> {
    return this.driver.savePositions(member, driverId, runId, input);
  }

  @Post('trips/:id/step')
  @HttpCode(HttpStatus.NO_CONTENT)
  step(
    @CurrentMember() member: Member,
    @CurrentDriver() driverId: string,
    @Param('id', { schema: idSchema }) tripId: string,
    @Body({ schema: driverStepSchema }) input: DriverStepInput,
  ): Promise<void> {
    return this.driver.step(member, driverId, tripId, input);
  }
}
