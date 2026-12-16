import {
  auditQuerySchema,
  openHistorySchema,
  type AuditPage,
  type AuditQuery,
  type HistoryCheck,
  type OpenHistoryInput,
} from '@armoosa/contracts';
import { Body, Controller, Get, HttpCode, HttpStatus, Post, Query } from '@nestjs/common';
import { CurrentClaims, CurrentMember, GuessLimit, Requires, type Member } from '../auth/access.js';
import type { AccessClaims } from '../auth/tokens.js';
import { HistoryService } from './history.service.js';

@Controller('companies/:companyId/audit')
export class AuditController {
  constructor(private readonly history: HistoryService) {}

  @Get()
  @Requires('audit:view')
  list(
    @CurrentMember() member: Member,
    @CurrentClaims() { sessionId }: AccessClaims,
    @Query({ schema: auditQuerySchema }) query: AuditQuery,
  ): Promise<AuditPage> {
    return this.history.list(member, sessionId, query);
  }

  @GuessLimit()
  @Post('open')
  @Requires('audit:view')
  @HttpCode(HttpStatus.NO_CONTENT)
  open(
    @CurrentMember() member: Member,
    @CurrentClaims() { sessionId }: AccessClaims,
    @Body({ schema: openHistorySchema }) input: OpenHistoryInput,
  ): Promise<void> {
    return this.history.open(member, sessionId, input);
  }

  @Get('check')
  @Requires('audit:view')
  check(
    @CurrentMember() member: Member,
    @CurrentClaims() { sessionId }: AccessClaims,
  ): Promise<HistoryCheck> {
    return this.history.check(member, sessionId);
  }
}
