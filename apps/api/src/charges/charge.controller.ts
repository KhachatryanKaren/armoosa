import {
  answerApprovalSchema,
  askApprovalSchema,
  chargeQuerySchema,
  idSchema,
  readyChargeQuerySchema,
  saveChargeSchema,
  saveChargesSchema,
  type AnswerApprovalInput,
  type ChargePage,
  type ChargeQuery,
  type OpenedCharge,
  type ReadyChargeQuery,
  type ReadyCharges,
  type SaveChargeInput,
  type SaveChargesInput,
} from '@armoosa/contracts';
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
import { ChargeService } from './charge.service.js';

@Controller('companies/:companyId')
export class ChargeController {
  constructor(private readonly charges: ChargeService) {}

  @Get('charges')
  @Requires('invoices:view')
  list(
    @CurrentMember() member: Member,
    @Query({ schema: chargeQuerySchema }) query: ChargeQuery,
  ): Promise<ChargePage> {
    return this.charges.list(member, query);
  }

  @Get('charges/ready')
  @Requires('invoices:edit')
  ready(
    @CurrentMember() member: Member,
    @Query({ schema: readyChargeQuerySchema }) query: ReadyChargeQuery,
  ): Promise<ReadyCharges> {
    return this.charges.ready(member, query);
  }

  @Post('charges')
  @Requires('invoices:edit')
  @HttpCode(HttpStatus.NO_CONTENT)
  saveMany(
    @CurrentMember() member: Member,
    @Body({ schema: saveChargesSchema }) input: SaveChargesInput,
  ): Promise<void> {
    return this.charges.saveMany(member, input);
  }

  @Get('charges/:tripId')
  @Requires('invoices:view')
  open(
    @CurrentMember() member: Member,
    @Param('tripId', { schema: idSchema }) tripId: string,
  ): Promise<OpenedCharge> {
    return this.charges.open(member, tripId);
  }

  @Put('charges/:tripId')
  @Requires('invoices:edit')
  @HttpCode(HttpStatus.NO_CONTENT)
  save(
    @CurrentMember() member: Member,
    @Param('tripId', { schema: idSchema }) tripId: string,
    @Body({ schema: saveChargeSchema }) input: SaveChargeInput,
  ): Promise<void> {
    return this.charges.save(member, tripId, input);
  }

  @Post('charges/:tripId/approval')
  @Requires('invoices:edit')
  @HttpCode(HttpStatus.NO_CONTENT)
  askApproval(
    @CurrentMember() member: Member,
    @Param('tripId', { schema: idSchema }) tripId: string,
    @Body({ schema: askApprovalSchema }) { reason }: { reason: string },
  ): Promise<void> {
    return this.charges.askApproval(member, tripId, reason);
  }

  @Post('charges/:tripId/approval/answer')
  @Requires('tripCorrections:edit')
  @HttpCode(HttpStatus.NO_CONTENT)
  answerApproval(
    @CurrentMember() member: Member,
    @Param('tripId', { schema: idSchema }) tripId: string,
    @Body({ schema: answerApprovalSchema }) input: AnswerApprovalInput,
  ): Promise<void> {
    return this.charges.answerApproval(member, tripId, input);
  }
}
