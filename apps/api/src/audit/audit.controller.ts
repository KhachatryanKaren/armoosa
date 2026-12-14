import { auditQuerySchema, type AuditPage, type AuditQuery } from '@armoosa/contracts';
import { Controller, Get, Query } from '@nestjs/common';
import { CurrentMember, Requires, type Member } from '../auth/access.js';
import { AuditService } from './audit.service.js';

@Controller('companies/:companyId/audit')
export class AuditController {
  constructor(private readonly audit: AuditService) {}

  @Get()
  @Requires('audit:view')
  list(
    @CurrentMember() member: Member,
    @Query({ schema: auditQuerySchema }) query: AuditQuery,
  ): Promise<AuditPage> {
    return this.audit.list(member.companyId, query);
  }
}
