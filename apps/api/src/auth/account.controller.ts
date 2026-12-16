import {
  changeNameSchema,
  changePasswordSchema,
  idSchema,
  type ChangeNameInput,
  type ChangePasswordInput,
  type SignedInDevice,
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
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import { deviceOf } from '../common/device.js';
import { CurrentClaims, GuessLimit } from './access.js';
import { AccountService } from './account.service.js';
import type { AccessClaims } from './tokens.js';

@Controller('auth')
export class AccountController {
  constructor(private readonly account: AccountService) {}

  @Get('devices')
  devices(@CurrentClaims() claims: AccessClaims): Promise<SignedInDevice[]> {
    return this.account.devices(claims);
  }

  @Delete('devices/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  signOutDevice(
    @CurrentClaims() claims: AccessClaims,
    @Param('id', { schema: idSchema }) id: string,
  ): Promise<void> {
    return this.account.signOutDevice(claims, id);
  }

  @Post('devices/sign-out-others')
  @HttpCode(HttpStatus.NO_CONTENT)
  signOutOthers(@CurrentClaims() claims: AccessClaims): Promise<void> {
    return this.account.signOutOthers(claims);
  }

  @Put('name')
  @HttpCode(HttpStatus.NO_CONTENT)
  changeName(
    @CurrentClaims() claims: AccessClaims,
    @Body({ schema: changeNameSchema }) input: ChangeNameInput,
    @Req() request: Request,
  ): Promise<void> {
    return this.account.changeName(claims, input, deviceOf(request));
  }

  @GuessLimit()
  @Post('password')
  @HttpCode(HttpStatus.NO_CONTENT)
  changePassword(
    @CurrentClaims() claims: AccessClaims,
    @Body({ schema: changePasswordSchema }) input: ChangePasswordInput,
    @Req() request: Request,
  ): Promise<void> {
    return this.account.changePassword(claims, input, deviceOf(request));
  }
}
