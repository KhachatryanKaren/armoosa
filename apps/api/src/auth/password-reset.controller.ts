import {
  forgotPasswordSchema,
  resetPasswordSchema,
  type ForgotPasswordAnswer,
  type ForgotPasswordInput,
  type ResetPasswordInput,
} from '@armoosa/contracts';
import { Body, Controller, HttpCode, HttpStatus, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { deviceOf } from '../common/device.js';
import { EmailService } from '../email/email.service.js';
import { GuessLimit, Public } from './access.js';
import { PasswordResetService } from './password-reset.service.js';

@Controller('auth')
export class PasswordResetController {
  constructor(
    private readonly passwordReset: PasswordResetService,
    private readonly email: EmailService,
  ) {}

  @Public()
  @GuessLimit()
  @Post('forgot-password')
  @HttpCode(HttpStatus.OK)
  request(
    @Body({ schema: forgotPasswordSchema }) { email }: ForgotPasswordInput,
  ): ForgotPasswordAnswer {
    this.passwordReset.request(email);
    return { delivery: this.email.mode };
  }

  @Public()
  @GuessLimit()
  @Post('reset-password')
  @HttpCode(HttpStatus.NO_CONTENT)
  reset(
    @Body({ schema: resetPasswordSchema }) input: ResetPasswordInput,
    @Req() request: Request,
  ): Promise<void> {
    return this.passwordReset.reset(input, deviceOf(request));
  }
}
