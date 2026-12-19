import {
  idSchema,
  reportProblemSchema,
  resolveProblemSchema,
  type ReportProblemInput,
  type ResolveProblemInput,
} from '@armoosa/contracts';
import { Body, Controller, HttpCode, HttpStatus, Param, Post } from '@nestjs/common';
import { CurrentMember, Requires, type Member } from '../auth/access.js';
import { ProblemService } from './problem.service.js';

@Controller('companies/:companyId')
export class ProblemController {
  constructor(private readonly problems: ProblemService) {}

  @Post('runs/:id/problems')
  @Requires('dispatch:edit')
  @HttpCode(HttpStatus.NO_CONTENT)
  report(
    @CurrentMember() member: Member,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: reportProblemSchema }) input: ReportProblemInput,
  ): Promise<void> {
    return this.problems.report(member, id, input);
  }

  @Post('problems/:id/resolve')
  @Requires('dispatch:edit')
  @HttpCode(HttpStatus.NO_CONTENT)
  resolve(
    @CurrentMember() member: Member,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: resolveProblemSchema }) input: ResolveProblemInput,
  ): Promise<void> {
    return this.problems.resolve(member, id, input);
  }
}
