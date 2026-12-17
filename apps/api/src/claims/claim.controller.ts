import {
  answerFileSchema,
  cancelReasonSchema,
  claimBatchQuerySchema,
  claimFormQuerySchema,
  claimPreviewQuerySchema,
  claimSetupSchema,
  idSchema,
  markSentSchema,
  newClaimAnswerSchema,
  newClaimBatchSchema,
  voidClaimsSchema,
  type AnswerFileInput,
  type AnswerFileResult,
  type ClaimBatchPage,
  type ClaimBatchQuery,
  type ClaimDownload,
  type ClaimFormQuery,
  type ClaimForms,
  type ClaimPreview,
  type ClaimPreviewQuery,
  type ClaimSetupInput,
  type NewClaimAnswerInput,
  type NewClaimBatchInput,
  type OpenedClaimBatch,
  type VoidClaimsInput,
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
import { ClaimAnswerFileService } from './claim-answer-file.service.js';
import { ClaimAnswerService } from './claim-answer.service.js';
import { ClaimSetupService } from './claim-setup.service.js';
import { ClaimService } from './claim.service.js';
import { ClaimVoidService } from './claim-void.service.js';

@Controller('companies/:companyId/claims')
export class ClaimController {
  constructor(
    private readonly claims: ClaimService,
    private readonly answers: ClaimAnswerService,
    private readonly answerFiles: ClaimAnswerFileService,
    private readonly setups: ClaimSetupService,
    private readonly voids: ClaimVoidService,
  ) {}

  @Get('setup')
  @Requires('claims:view')
  readSetup(@CurrentMember() member: Member): Promise<ClaimSetupInput> {
    return this.setups.read(member);
  }

  @Put('setup')
  @Requires('claims:edit')
  saveSetup(
    @CurrentMember() member: Member,
    @Body({ schema: claimSetupSchema }) input: ClaimSetupInput,
  ): Promise<ClaimSetupInput> {
    return this.setups.save(member, input);
  }

  @Post('answer-file')
  @Requires('claims:edit')
  @HttpCode(HttpStatus.OK)
  readAnswerFile(
    @CurrentMember() member: Member,
    @Body({ schema: answerFileSchema }) input: AnswerFileInput,
  ): Promise<AnswerFileResult> {
    return this.answerFiles.read(member, input);
  }

  @Get('preview')
  @Requires('claims:view')
  preview(
    @CurrentMember() member: Member,
    @Query({ schema: claimPreviewQuerySchema }) query: ClaimPreviewQuery,
  ): Promise<ClaimPreview> {
    return this.claims.preview(member, query);
  }

  @Get('batches')
  @Requires('claims:view')
  list(
    @CurrentMember() member: Member,
    @Query({ schema: claimBatchQuerySchema }) query: ClaimBatchQuery,
  ): Promise<ClaimBatchPage> {
    return this.claims.list(member, query);
  }

  @Post('batches')
  @Requires('claims:edit')
  create(
    @CurrentMember() member: Member,
    @Body({ schema: newClaimBatchSchema }) input: NewClaimBatchInput,
  ): Promise<{ id: string }> {
    return this.claims.create(member, input);
  }

  @Get('batches/:id')
  @Requires('claims:view')
  open(
    @CurrentMember() member: Member,
    @Param('id', { schema: idSchema }) id: string,
  ): Promise<OpenedClaimBatch> {
    return this.claims.open(member, id);
  }

  @Get('batches/:id/file')
  @Requires('claims:edit')
  download(
    @CurrentMember() member: Member,
    @Param('id', { schema: idSchema }) id: string,
  ): Promise<ClaimDownload> {
    return this.claims.download(member, id);
  }

  @Get('batches/:id/forms')
  @Requires('claims:edit')
  forms(
    @CurrentMember() member: Member,
    @Param('id', { schema: idSchema }) id: string,
    @Query({ schema: claimFormQuerySchema }) { page }: ClaimFormQuery,
  ): Promise<ClaimForms> {
    return this.claims.forms(member, id, page);
  }

  @Post('batches/:id/sent')
  @Requires('claims:edit')
  @HttpCode(HttpStatus.NO_CONTENT)
  markSent(
    @CurrentMember() member: Member,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: markSentSchema }) { isSent }: { isSent: boolean },
  ): Promise<void> {
    return this.claims.markSent(member, id, isSent);
  }

  @Post('batches/:id/cancel')
  @Requires('claims:edit')
  @HttpCode(HttpStatus.NO_CONTENT)
  cancelAll(
    @CurrentMember() member: Member,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: cancelReasonSchema }) { reason }: { reason: string },
  ): Promise<void> {
    return this.claims.cancel(member, id, null, reason);
  }

  /** Creates a file that asks the payer to cancel claims. */
  @Post('batches/:id/void')
  @Requires('claims:edit')
  voidClaims(
    @CurrentMember() member: Member,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: voidClaimsSchema }) input: VoidClaimsInput,
  ): Promise<{ id: string }> {
    return this.voids.create(member, id, input);
  }

  @Post('batches/:id/claims/:claimId/cancel')
  @Requires('claims:edit')
  @HttpCode(HttpStatus.NO_CONTENT)
  cancelOne(
    @CurrentMember() member: Member,
    @Param('id', { schema: idSchema }) id: string,
    @Param('claimId', { schema: idSchema }) claimId: string,
    @Body({ schema: cancelReasonSchema }) { reason }: { reason: string },
  ): Promise<void> {
    return this.claims.cancel(member, id, claimId, reason);
  }

  @Post('batches/:id/claims/:claimId/correct')
  @Requires('claims:edit')
  @HttpCode(HttpStatus.NO_CONTENT)
  correct(
    @CurrentMember() member: Member,
    @Param('id', { schema: idSchema }) id: string,
    @Param('claimId', { schema: idSchema }) claimId: string,
    @Body({ schema: cancelReasonSchema }) { reason }: { reason: string },
  ): Promise<void> {
    return this.answers.correct(member, id, claimId, reason);
  }

  @Post('batches/:id/answers')
  @Requires('claims:edit')
  @HttpCode(HttpStatus.NO_CONTENT)
  addAnswer(
    @CurrentMember() member: Member,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: newClaimAnswerSchema }) input: NewClaimAnswerInput,
  ): Promise<void> {
    return this.answers.add(member, id, input);
  }

  @Post('batches/:id/answers/:answerId/cancel')
  @Requires('claims:edit')
  @HttpCode(HttpStatus.NO_CONTENT)
  cancelAnswer(
    @CurrentMember() member: Member,
    @Param('id', { schema: idSchema }) id: string,
    @Param('answerId', { schema: idSchema }) answerId: string,
    @Body({ schema: cancelReasonSchema }) { reason }: { reason: string },
  ): Promise<void> {
    return this.answers.cancel(member, id, answerId, reason);
  }
}
