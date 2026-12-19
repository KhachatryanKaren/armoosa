import { handleAlertSchema, type Alert, type HandleAlertInput } from '@armoosa/contracts';
import { Body, Controller, Get, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { CurrentMember, Requires, type Member } from '../auth/access.js';
import { AlertService } from './alert.service.js';

@Controller('companies/:companyId/alerts')
export class AlertController {
  constructor(private readonly alerts: AlertService) {}

  @Get()
  @Requires('dispatch:view')
  list(@CurrentMember() member: Member): Promise<Alert[]> {
    return this.alerts.list(member);
  }

  @Post('handle')
  @Requires('dispatch:edit')
  @HttpCode(HttpStatus.NO_CONTENT)
  handle(
    @CurrentMember() member: Member,
    @Body({ schema: handleAlertSchema }) input: HandleAlertInput,
  ): Promise<void> {
    return this.alerts.handle(member, input);
  }
}
