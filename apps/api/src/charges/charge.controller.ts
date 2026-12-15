import {
  chargeQuerySchema,
  idSchema,
  saveChargeSchema,
  type ChargePage,
  type ChargeQuery,
  type OpenedCharge,
  type SaveChargeInput,
} from '@armoosa/contracts';
import { Body, Controller, Get, HttpCode, HttpStatus, Param, Put, Query } from '@nestjs/common';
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
}
