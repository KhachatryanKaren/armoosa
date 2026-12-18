import {
  conversationQuerySchema,
  driverMessageSchema,
  idSchema,
  officeMessageSchema,
  readMessagesSchema,
  type Conversation,
  type ConversationQuery,
  type DriverMessageInput,
  type MessageThread,
  type OfficeMessageInput,
  type ReadMessagesInput,
} from '@armoosa/contracts';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import {
  CurrentDriver,
  CurrentMember,
  Requires,
  RequiresDriver,
  type Member,
} from '../auth/access.js';
import { MessageService } from './message.service.js';

@Controller('companies/:companyId/messages')
export class MessageController {
  constructor(private readonly messages: MessageService) {}

  @Get()
  @Requires('dispatch:view')
  threads(@CurrentMember() member: Member): Promise<MessageThread[]> {
    return this.messages.threads(member);
  }

  @Post()
  @Requires('dispatch:edit')
  @HttpCode(HttpStatus.NO_CONTENT)
  send(
    @CurrentMember() member: Member,
    @Body({ schema: officeMessageSchema }) input: OfficeMessageInput,
  ): Promise<void> {
    return this.messages.sendToDrivers(member, input);
  }

  @Get(':driverId')
  @Requires('dispatch:view')
  conversation(
    @CurrentMember() member: Member,
    @Param('driverId', { schema: idSchema }) driverId: string,
    @Query({ schema: conversationQuerySchema }) query: ConversationQuery,
  ): Promise<Conversation> {
    return this.messages.conversation(member, driverId, query);
  }

  /** Only people who can answer, so a message never looks done because somebody looked at it. */
  @Post(':driverId/read')
  @Requires('dispatch:edit')
  @HttpCode(HttpStatus.NO_CONTENT)
  read(
    @CurrentMember() member: Member,
    @Param('driverId', { schema: idSchema }) driverId: string,
    @Body({ schema: readMessagesSchema }) input: ReadMessagesInput,
  ): Promise<void> {
    return this.messages.read(member, driverId, true, input);
  }
}

/** Messages with drivers that stay on top, also those about a trip. */
@Controller('companies/:companyId/message-pins/:id')
@Requires('dispatch:edit')
export class MessagePinController {
  constructor(private readonly messages: MessageService) {}

  @Put()
  @HttpCode(HttpStatus.NO_CONTENT)
  pin(
    @CurrentMember() member: Member,
    @Param('id', { schema: idSchema }) id: string,
  ): Promise<void> {
    return this.messages.pin(member, id);
  }

  @Delete()
  @HttpCode(HttpStatus.NO_CONTENT)
  unpin(
    @CurrentMember() member: Member,
    @Param('id', { schema: idSchema }) id: string,
  ): Promise<void> {
    return this.messages.unpin(member, id);
  }
}

/** The same messages in the app of the driver. */
@Controller('companies/:companyId/driver/messages')
@RequiresDriver()
export class DriverMessageController {
  constructor(private readonly messages: MessageService) {}

  @Get()
  conversation(
    @CurrentMember() member: Member,
    @CurrentDriver() driverId: string,
    @Query({ schema: conversationQuerySchema }) query: ConversationQuery,
  ): Promise<Conversation> {
    return this.messages.conversation(member, driverId, query);
  }

  @Post()
  @HttpCode(HttpStatus.NO_CONTENT)
  send(
    @CurrentMember() member: Member,
    @CurrentDriver() driverId: string,
    @Body({ schema: driverMessageSchema }) input: DriverMessageInput,
  ): Promise<void> {
    return this.messages.sendToOffice(member, driverId, input);
  }

  @Post('read')
  @HttpCode(HttpStatus.NO_CONTENT)
  read(
    @CurrentMember() member: Member,
    @CurrentDriver() driverId: string,
    @Body({ schema: readMessagesSchema }) input: ReadMessagesInput,
  ): Promise<void> {
    return this.messages.read(member, driverId, false, input);
  }
}
