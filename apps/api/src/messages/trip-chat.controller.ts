import {
  conversationQuerySchema,
  driverMessageSchema,
  idSchema,
  readMessagesSchema,
  tripMessageSchema,
  type ConversationQuery,
  type DriverMessageInput,
  type DriverTripChat,
  type OpenedTripChat,
  type ReadMessagesInput,
  type TripChat,
  type TripMessageInput,
} from '@armoosa/contracts';
import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Query } from '@nestjs/common';
import {
  CurrentDriver,
  CurrentMember,
  Requires,
  RequiresDriver,
  type Member,
} from '../auth/access.js';
import { TripChatService } from './trip-chat.service.js';

@Controller('companies/:companyId/trip-chats')
export class TripChatController {
  constructor(private readonly chats: TripChatService) {}

  @Get()
  @Requires('dispatch:view')
  list(@CurrentMember() member: Member): Promise<TripChat[]> {
    return this.chats.list(member);
  }

  @Get(':tripId')
  @Requires('dispatch:view')
  open(
    @CurrentMember() member: Member,
    @Param('tripId', { schema: idSchema }) tripId: string,
    @Query({ schema: conversationQuerySchema }) query: ConversationQuery,
  ): Promise<OpenedTripChat> {
    return this.chats.open(member, tripId, query);
  }

  @Post(':tripId')
  @Requires('dispatch:edit')
  @HttpCode(HttpStatus.NO_CONTENT)
  write(
    @CurrentMember() member: Member,
    @Param('tripId', { schema: idSchema }) tripId: string,
    @Body({ schema: tripMessageSchema }) input: TripMessageInput,
  ): Promise<void> {
    return this.chats.write(member, tripId, input);
  }

  /** Only people who can answer, like the other messages of drivers. */
  @Post(':tripId/read')
  @Requires('dispatch:edit')
  @HttpCode(HttpStatus.NO_CONTENT)
  read(
    @CurrentMember() member: Member,
    @Param('tripId', { schema: idSchema }) tripId: string,
    @Body({ schema: readMessagesSchema }) input: ReadMessagesInput,
  ): Promise<void> {
    return this.chats.read(member, tripId, input);
  }
}

/** The same messages in the app of the driver. */
@Controller('companies/:companyId/driver/trip-chats/:tripId')
@RequiresDriver()
export class DriverTripChatController {
  constructor(private readonly chats: TripChatService) {}

  @Get()
  open(
    @CurrentMember() member: Member,
    @CurrentDriver() driverId: string,
    @Param('tripId', { schema: idSchema }) tripId: string,
    @Query({ schema: conversationQuerySchema }) query: ConversationQuery,
  ): Promise<DriverTripChat> {
    return this.chats.openForDriver(member, driverId, tripId, query);
  }

  @Post()
  @HttpCode(HttpStatus.NO_CONTENT)
  write(
    @CurrentMember() member: Member,
    @CurrentDriver() driverId: string,
    @Param('tripId', { schema: idSchema }) tripId: string,
    @Body({ schema: driverMessageSchema }) input: DriverMessageInput,
  ): Promise<void> {
    return this.chats.writeForDriver(member, driverId, tripId, input);
  }

  @Post('read')
  @HttpCode(HttpStatus.NO_CONTENT)
  read(
    @CurrentMember() member: Member,
    @CurrentDriver() driverId: string,
    @Param('tripId', { schema: idSchema }) tripId: string,
    @Body({ schema: readMessagesSchema }) input: ReadMessagesInput,
  ): Promise<void> {
    return this.chats.readForDriver(member, driverId, tripId, input);
  }
}
