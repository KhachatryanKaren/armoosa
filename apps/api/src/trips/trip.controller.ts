import {
  assignManySchema,
  assignTripSchema,
  boardQuerySchema,
  cancelManySchema,
  changeRunSchema,
  correctDetailsSchema,
  correctTripSchema,
  coverageQuerySchema,
  idSchema,
  newTripSchema,
  outsideTripSchema,
  tripImportSchema,
  tripInputSchema,
  tripLogQuerySchema,
  tripQuerySchema,
  tripStepSchema,
  type AssignedMany,
  type AssignManyInput,
  type Board,
  type CancelledMany,
  type CancelManyInput,
  type ChangeRunInput,
  type CorrectDetailsInput,
  type CorrectTripInput,
  type Coverage,
  type CoverageQuery,
  type NewTripInput,
  type OpenedTrip,
  type OutsideTripInput,
  type PassengerRide,
  type RunSuggestions,
  type Trip,
  type TripImportInput,
  type TripImportResult,
  type TripInput,
  type TripLog,
  type TripLogQuery,
  type TripPage,
  type TripQuery,
  type TripStep,
} from '@armoosa/contracts';
import { can } from '@armoosa/domain';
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
import { forbidden } from '../common/app-error.js';
import { AssignmentService } from './assignment.service.js';
import { CancelService } from './cancel.service.js';
import { PassengerService } from './passenger.service.js';
import { TripImportService } from './trip-import.service.js';
import { TripLogService } from './trip-log.service.js';
import { TripService } from './trip.service.js';

@Controller('companies/:companyId')
export class TripController {
  constructor(
    private readonly trips: TripService,
    private readonly passengers: PassengerService,
    private readonly imports: TripImportService,
    private readonly assignments: AssignmentService,
    private readonly cancels: CancelService,
    private readonly logs: TripLogService,
  ) {}

  @Get('board')
  @Requires('dispatch:view')
  board(
    @CurrentMember() member: Member,
    @Query({ schema: boardQuerySchema }) { date }: { date: string },
  ): Promise<Board> {
    return this.trips.board(member, date);
  }

  @Get('board/suggestions')
  @Requires('dispatch:edit')
  suggestions(
    @CurrentMember() member: Member,
    @Query({ schema: boardQuerySchema }) { date }: { date: string },
  ): Promise<RunSuggestions> {
    return this.assignments.suggest(member, date);
  }

  @Post('board/assign')
  @Requires('dispatch:edit')
  @HttpCode(HttpStatus.OK)
  assignMany(
    @CurrentMember() member: Member,
    @Body({ schema: assignManySchema }) { items }: AssignManyInput,
  ): Promise<AssignedMany> {
    return this.assignments.assign(member, items);
  }

  @Get('trips')
  @Requires('trips:view')
  list(
    @CurrentMember() member: Member,
    @Query({ schema: tripQuerySchema }) query: TripQuery,
  ): Promise<TripPage> {
    return this.trips.list(member, query);
  }

  @Get('trip-log')
  @Requires('trips:view')
  log(
    @CurrentMember() member: Member,
    @Query({ schema: tripLogQuerySchema }) query: TripLogQuery,
  ): Promise<TripLog> {
    return this.logs.read(member, query);
  }

  @Get('trips/:id')
  @Requires('trips:view')
  open(
    @CurrentMember() member: Member,
    @Param('id', { schema: idSchema }) id: string,
  ): Promise<OpenedTrip> {
    return this.trips.open(member, id);
  }

  /** The people who plan trips need the address of a passenger, not the whole record. */
  @Get('passengers/:id/ride')
  @Requires('trips:edit', 'schedules:edit')
  ride(
    @CurrentMember() member: Member,
    @Param('id', { schema: idSchema }) id: string,
  ): Promise<PassengerRide> {
    return this.passengers.ride(member, id);
  }

  @Get('passengers/:id/coverage')
  @Requires('trips:edit', 'schedules:edit')
  coverage(
    @CurrentMember() member: Member,
    @Param('id', { schema: idSchema }) id: string,
    @Query({ schema: coverageQuerySchema }) query: CoverageQuery,
  ): Promise<Coverage> {
    return this.passengers.coverage(member, id, query);
  }

  @Post('trips')
  @Requires('trips:edit')
  create(
    @CurrentMember() member: Member,
    @Body({ schema: newTripSchema }) input: NewTripInput,
  ): Promise<Trip[]> {
    return this.trips.create(member, input);
  }

  @Post('trips/import')
  @Requires('trips:edit')
  @HttpCode(HttpStatus.OK)
  import(
    @CurrentMember() member: Member,
    @Body({ schema: tripImportSchema }) input: TripImportInput,
  ): Promise<TripImportResult> {
    return this.imports.run(member, input);
  }

  @Post('trips/cancel')
  @Requires('dispatch:edit')
  @HttpCode(HttpStatus.OK)
  cancelMany(
    @CurrentMember() member: Member,
    @Body({ schema: cancelManySchema }) input: CancelManyInput,
  ): Promise<CancelledMany> {
    return this.cancels.cancel(member, input);
  }

  /** Saved as completed, so it needs the right to change the status as well. */
  @Post('trips/outside')
  @Requires('trips:edit')
  createOutside(
    @CurrentMember() member: Member,
    @Body({ schema: outsideTripSchema }) input: OutsideTripInput,
  ): Promise<Trip> {
    if (!can(member, 'dispatch:edit')) {
      throw forbidden('This needs the right to change the status of trips');
    }
    return this.trips.createOutside(member, input);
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

  @Post('trips/:id/correct')
  @Requires('tripCorrections:edit')
  @HttpCode(HttpStatus.OK)
  correct(
    @CurrentMember() member: Member,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: correctTripSchema }) input: CorrectTripInput,
  ): Promise<Trip> {
    return this.trips.correct(member, id, input);
  }

  @Post('trips/:id/correct-details')
  @Requires('tripCorrections:edit')
  @HttpCode(HttpStatus.OK)
  correctDetails(
    @CurrentMember() member: Member,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: correctDetailsSchema }) input: CorrectDetailsInput,
  ): Promise<Trip> {
    return this.trips.correctDetails(member, id, input);
  }

  @Put('runs/:id/crew')
  @Requires('dispatch:edit')
  @HttpCode(HttpStatus.NO_CONTENT)
  changeRun(
    @CurrentMember() member: Member,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: changeRunSchema }) input: ChangeRunInput,
  ): Promise<void> {
    return this.trips.changeRun(member, id, input);
  }
}
