import {
  chatTextSchema,
  conversationQuerySchema,
  groupSchema,
  idSchema,
  pairSchema,
  readMessagesSchema,
  type Chat,
  type ChatPeople,
  type ChatTextInput,
  type ConversationQuery,
  type CreatedChat,
  type DriverChats,
  type GroupInput,
  type OpenedChat,
  type PairInput,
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
  RequiresOffice,
  type Member,
} from '../auth/access.js';
import { ChangeForDrivers } from '../changes/change.interceptor.js';
import { ChatService } from './chat.service.js';

/** Everybody in the office can write to colleagues. Groups need the right to write to drivers. */
@Controller('companies/:companyId/chats')
@RequiresOffice()
export class ChatController {
  constructor(private readonly chats: ChatService) {}

  @Get()
  list(@CurrentMember() member: Member): Promise<Chat[]> {
    return this.chats.list(member);
  }

  /** Only names, so everybody in the office can read them. */
  @Get('people')
  people(@CurrentMember() member: Member): Promise<ChatPeople> {
    return this.chats.people(member);
  }

  @Post()
  @Requires('dispatch:edit')
  createGroup(
    @CurrentMember() member: Member,
    @Body({ schema: groupSchema }) input: GroupInput,
  ): Promise<CreatedChat> {
    return this.chats.createGroup(member, input);
  }

  @Post('pairs')
  openPair(
    @CurrentMember() member: Member,
    @Body({ schema: pairSchema }) { userId }: PairInput,
  ): Promise<CreatedChat> {
    return this.chats.openPair(member, userId);
  }

  @Put(':id')
  @Requires('dispatch:edit')
  @HttpCode(HttpStatus.NO_CONTENT)
  changeGroup(
    @CurrentMember() member: Member,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: groupSchema }) input: GroupInput,
  ): Promise<void> {
    return this.chats.changeGroup(member, id, input);
  }

  @Post(':id/leave')
  @HttpCode(HttpStatus.NO_CONTENT)
  leaveGroup(
    @CurrentMember() member: Member,
    @Param('id', { schema: idSchema }) id: string,
  ): Promise<void> {
    return this.chats.leaveGroup(member, id);
  }

  @Get(':id')
  open(
    @CurrentMember() member: Member,
    @Param('id', { schema: idSchema }) id: string,
    @Query({ schema: conversationQuerySchema }) query: ConversationQuery,
  ): Promise<OpenedChat> {
    return this.chats.open(member, id, query);
  }

  @Post(':id/messages')
  @HttpCode(HttpStatus.NO_CONTENT)
  write(
    @CurrentMember() member: Member,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: chatTextSchema }) input: ChatTextInput,
  ): Promise<void> {
    return this.chats.write(member, id, input);
  }

  @Post(':id/read')
  @HttpCode(HttpStatus.NO_CONTENT)
  read(
    @CurrentMember() member: Member,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: readMessagesSchema }) input: ReadMessagesInput,
  ): Promise<void> {
    return this.chats.read(member, id, input);
  }

  /** Everybody from the office who is in the chat. Drivers only see it. */
  @Put(':id/pins/:messageId')
  @HttpCode(HttpStatus.NO_CONTENT)
  pin(
    @CurrentMember() member: Member,
    @Param('id', { schema: idSchema }) id: string,
    @Param('messageId', { schema: idSchema }) messageId: string,
  ): Promise<void> {
    return this.chats.pin(member, id, messageId);
  }

  @Delete(':id/pins/:messageId')
  @HttpCode(HttpStatus.NO_CONTENT)
  unpin(
    @CurrentMember() member: Member,
    @Param('id', { schema: idSchema }) id: string,
    @Param('messageId', { schema: idSchema }) messageId: string,
  ): Promise<void> {
    return this.chats.unpin(member, id, messageId);
  }
}

/** The groups of a driver, in the app of the driver. */
@Controller('companies/:companyId/driver/chats')
@RequiresDriver()
export class DriverChatController {
  constructor(private readonly chats: ChatService) {}

  @Get()
  list(@CurrentMember() member: Member, @CurrentDriver() driverId: string): Promise<DriverChats> {
    return this.chats.listForDriver(member, driverId);
  }

  @Get(':id')
  open(
    @CurrentMember() member: Member,
    @Param('id', { schema: idSchema }) id: string,
    @Query({ schema: conversationQuerySchema }) query: ConversationQuery,
  ): Promise<OpenedChat> {
    return this.chats.open(member, id, query);
  }

  /** The other drivers of the group have to learn it too. */
  @Post(':id/messages')
  @ChangeForDrivers()
  @HttpCode(HttpStatus.NO_CONTENT)
  write(
    @CurrentMember() member: Member,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: chatTextSchema }) input: ChatTextInput,
  ): Promise<void> {
    return this.chats.write(member, id, input);
  }

  @Post(':id/read')
  @HttpCode(HttpStatus.NO_CONTENT)
  read(
    @CurrentMember() member: Member,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: readMessagesSchema }) input: ReadMessagesInput,
  ): Promise<void> {
    return this.chats.read(member, id, input);
  }
}
