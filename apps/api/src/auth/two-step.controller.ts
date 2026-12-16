import {
  confirmTwoStepSchema,
  startTwoStepSchema,
  twoStepProofSchema,
  type ConfirmTwoStepInput,
  type RecoveryCodes,
  type StartTwoStepInput,
  type TwoStep,
  type TwoStepProof,
  type TwoStepSecret,
} from '@armoosa/contracts';
import { Body, Controller, Get, HttpCode, HttpStatus, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { deviceOf } from '../common/device.js';
import { CurrentClaims, GuessLimit } from './access.js';
import type { AccessClaims } from './tokens.js';
import { TwoStepService } from './two-step.service.js';

/** Every signed-in person manages their own two-step login. */
@Controller('auth/two-step')
export class TwoStepController {
  constructor(private readonly twoStep: TwoStepService) {}

  @Get()
  read(@CurrentClaims() { userId }: AccessClaims): Promise<TwoStep> {
    return this.twoStep.read(userId);
  }

  @GuessLimit()
  @Post('start')
  @HttpCode(HttpStatus.OK)
  start(
    @CurrentClaims() { userId }: AccessClaims,
    @Body({ schema: startTwoStepSchema }) { password }: StartTwoStepInput,
  ): Promise<TwoStepSecret> {
    return this.twoStep.start(userId, password);
  }

  @GuessLimit()
  @Post('confirm')
  @HttpCode(HttpStatus.OK)
  confirm(
    @CurrentClaims() claims: AccessClaims,
    @Body({ schema: confirmTwoStepSchema }) { code }: ConfirmTwoStepInput,
    @Req() request: Request,
  ): Promise<RecoveryCodes> {
    return this.twoStep.confirm(claims, code, deviceOf(request));
  }

  @GuessLimit()
  @Post('recovery-codes')
  @HttpCode(HttpStatus.OK)
  renewRecoveryCodes(
    @CurrentClaims() { userId }: AccessClaims,
    @Body({ schema: twoStepProofSchema }) proof: TwoStepProof,
    @Req() request: Request,
  ): Promise<RecoveryCodes> {
    return this.twoStep.renewRecoveryCodes(userId, proof, deviceOf(request));
  }

  @GuessLimit()
  @Post('off')
  @HttpCode(HttpStatus.NO_CONTENT)
  turnOff(
    @CurrentClaims() { userId }: AccessClaims,
    @Body({ schema: twoStepProofSchema }) proof: TwoStepProof,
    @Req() request: Request,
  ): Promise<void> {
    return this.twoStep.turnOff(userId, proof, deviceOf(request));
  }
}
