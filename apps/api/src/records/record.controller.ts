import {
  idSchema,
  permissionsToChoose,
  RECORD_KINDS,
  recordDefinition,
  recordQuerySchema,
  recordVersionSchema,
  type OpenedRecord,
  type RecordItem,
  type RecordKind,
  type RecordOptions,
  type RecordPage,
  type RecordQuery,
  type RecordVersion,
} from '@armoosa/contracts';
import type { Permission, PermissionAction } from '@armoosa/domain';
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
  type Type,
} from '@nestjs/common';
import { CurrentMember, Requires, type Member } from '../auth/access.js';
import { RecordService } from './record.service.js';

/** Builds the routes of one kind, with its own permissions and its own input check. */
function createRecordController(kind: RecordKind): Type {
  const { area, input: schema } = recordDefinition(kind);
  const permission = (action: PermissionAction) => `${area}:${action}` as Permission;
  const mayChoose = permissionsToChoose(kind) as [Permission, ...Permission[]];

  @Controller(`companies/:companyId/records/${kind}`)
  class RecordController {
    constructor(private readonly records: RecordService) {}

    @Get()
    @Requires(permission('view'))
    list(
      @CurrentMember() member: Member,
      @Query({ schema: recordQuerySchema }) query: RecordQuery,
    ): Promise<RecordPage> {
      return this.records.list(member, kind, query);
    }

    @Get('options')
    @Requires(...mayChoose)
    options(
      @CurrentMember() member: Member,
      @Query({ schema: recordQuerySchema }) query: RecordQuery,
    ): Promise<RecordOptions> {
      return this.records.options(member, kind, query);
    }

    @Get(':id')
    @Requires(permission('view'))
    open(
      @CurrentMember() member: Member,
      @Param('id', { schema: idSchema }) id: string,
    ): Promise<OpenedRecord> {
      return this.records.open(member, kind, id);
    }

    @Post()
    @Requires(permission('edit'))
    create(
      @CurrentMember() member: Member,
      @Body({ schema }) input: Record<string, unknown>,
    ): Promise<RecordItem> {
      return this.records.create(member, kind, input);
    }

    @Put(':id')
    @Requires(permission('edit'))
    update(
      @CurrentMember() member: Member,
      @Param('id', { schema: idSchema }) id: string,
      @Query({ schema: recordVersionSchema }) { version }: RecordVersion,
      @Body({ schema }) input: Record<string, unknown>,
    ): Promise<RecordItem> {
      return this.records.update(member, kind, id, input, version);
    }

    @Delete(':id')
    @Requires(permission('delete'))
    @HttpCode(HttpStatus.NO_CONTENT)
    remove(
      @CurrentMember() member: Member,
      @Param('id', { schema: idSchema }) id: string,
    ): Promise<void> {
      return this.records.remove(member, kind, id);
    }
  }

  return RecordController;
}

export const recordControllers = RECORD_KINDS.map(createRecordController);
