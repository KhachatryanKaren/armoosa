import {
  assignTripSchema,
  boardQuerySchema,
  idSchema,
  newTripSchema,
  tripInputSchema,
  tripQuerySchema,
  tripStepSchema,
  type Board,
  type NewTripInput,
  type OpenedTrip,
  type Trip,
  type TripInput,
  type TripPage,
  type TripQuery,
  type TripStep,
} from '@armoosa/contracts';
import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { CurrentMember, Requires, type Member } from '../auth/access.js';
import { TripService } from './trip.service.js';

@Controller('companies/:companyId')
export class TripController {
  constructor(private readonly trips: TripService) {}

  @Get('board')
  @Requires('dispatch:view')
  board(
    @CurrentMember() member: Member,
    @Query({ schema: boardQuerySchema }) { date }: { date: string },
  ): Promise<Board> {
    return this.trips.board(member, date);
  }

  @Get('trips')
  @Requires('trips:view')
  list(
    @CurrentMember() member: Member,
    @Query({ schema: tripQuerySchema }) query: TripQuery,
  ): Promise<TripPage> {
    return this.trips.list(member, query);
  }

  @Get('trips/:id')
  @Requires('trips:view')
  open(
    @CurrentMember() member: Member,
    @Param('id', { schema: idSchema }) id: string,
  ): Promise<OpenedTrip> {
    return this.trips.open(member, id);
  }

  @Post('trips')
  @Requires('trips:edit')
  create(
    @CurrentMember() member: Member,
    @Body({ schema: newTripSchema }) input: NewTripInput,
  ): Promise<Trip[]> {
    return this.trips.create(member, input);
  }

  @Put('trips/:id')
  @Requires('trips:edit')
  update(
    @CurrentMember() member: Member,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: tripInputSchema }) input: TripInput,
  ): Promise<Trip> {
    return this.trips.update(member, id, input);
  }

  @Post('trips/:id/step')
  @Requires('dispatch:edit')
  @HttpCode(HttpStatus.OK)
  step(
    @CurrentMember() member: Member,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: tripStepSchema }) step: TripStep,
  ): Promise<Trip> {
    return this.trips.step(member, id, step);
  }

  @Put('trips/:id/run')
  @Requires('dispatch:edit')
  assign(
    @CurrentMember() member: Member,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: assignTripSchema }) { runId }: { runId: string | null },
  ): Promise<Trip> {
    return this.trips.assign(member, id, runId);
  }
}
