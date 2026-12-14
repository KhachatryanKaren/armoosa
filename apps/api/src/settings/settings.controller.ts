import { companySettingsSchema, type CompanySettings } from '@armoosa/contracts';
import type { Transaction } from '@armoosa/database';
import { Body, Controller, Get, Put } from '@nestjs/common';
import { AuditService, changedValues } from '../audit/audit.service.js';
import { CurrentMember, Requires, type Member } from '../auth/access.js';

async function load(tx: Transaction, companyId: string): Promise<CompanySettings> {
  const company = await tx.company.findUniqueOrThrow({
    where: { id: companyId },
    include: { settings: true },
  });
  // Unknown keys, such as ids and dates, are removed by the schema.
  return companySettingsSchema.parse({ ...company.settings, name: company.name });
}

@Controller('companies/:companyId/settings')
export class SettingsController {
  constructor(private readonly audit: AuditService) {}

  @Get()
  @Requires('settings:view')
  read(@CurrentMember() member: Member): Promise<CompanySettings> {
    return member.run((tx) => load(tx, member.companyId));
  }

  @Put()
  @Requires('settings:edit')
  save(
    @CurrentMember() member: Member,
    @Body({ schema: companySettingsSchema }) input: CompanySettings,
  ): Promise<CompanySettings> {
    const { companyId } = member;
    return member.run(async (tx) => {
      const changes = changedValues(await load(tx, companyId), input);
      if (changes !== null) {
        const { name, ...settings } = input;
        await tx.company.update({ where: { id: companyId }, data: { name } });
        await tx.companySettings.update({ where: { companyId }, data: settings });
        await this.audit.record(tx, member, {
          action: 'UPDATE',
          entityType: 'settings',
          entityId: companyId,
          ...changes,
        });
      }
      return input;
    });
  }
}
