import {
  IMPORT_KINDS,
  importSchema,
  recordDefinition,
  type ImportInput,
  type ImportKind,
  type ImportResult,
} from '@armoosa/contracts';
import type { Permission } from '@armoosa/domain';
import { Body, Controller, HttpCode, HttpStatus, Post, type Type } from '@nestjs/common';
import { CurrentMember, Requires, type Member } from '../auth/access.js';
import { ImportService } from './import.service.js';

function createImportController(kind: ImportKind): Type {
  @Controller(`companies/:companyId/records/${kind}/import`)
  class ImportController {
    constructor(private readonly imports: ImportService) {}

    @Post()
    @Requires(`${recordDefinition(kind).area}:edit` as Permission)
    @HttpCode(HttpStatus.OK)
    run(
      @CurrentMember() member: Member,
      @Body({ schema: importSchema }) input: ImportInput,
    ): Promise<ImportResult> {
      return this.imports.run(member, kind, input);
    }
  }

  return ImportController;
}

export const importControllers = IMPORT_KINDS.map(createImportController);
