import {
  accessSchema,
  idSchema,
  identitySchema,
  inviteSchema,
  jobTitleSchema,
  type AccessInput,
  type CreatedInvitation,
  type IdentityInput,
  type InviteInput,
  type JobTitleInput,
  type Team,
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
} from '@nestjs/common';
import {
  CurrentMember,
  GuessLimit,
  Requires,
  RequiresOffice,
  type Member,
} from '../auth/access.js';
import { TeamService } from './team.service.js';

@Controller('companies/:companyId/team')
export class TeamController {
  constructor(private readonly team: TeamService) {}

  @Get()
  @Requires('team:view')
  list(@CurrentMember() member: Member): Promise<Team> {
    return this.team.list(member);
  }

  @Post('invitations')
  @Requires('team:edit')
  invite(
    @CurrentMember() member: Member,
    @Body({ schema: inviteSchema }) input: InviteInput,
  ): Promise<CreatedInvitation> {
    return this.team.invite(member, input);
  }

  /** A new link, because the old one is too old or was lost. */
  @Post('invitations/:id/renew')
  @Requires('team:edit')
  @HttpCode(HttpStatus.OK)
  renewInvitation(
    @CurrentMember() member: Member,
    @Param('id', { schema: idSchema }) id: string,
  ): Promise<CreatedInvitation> {
    return this.team.renewInvitation(member, id);
  }

  @Delete('invitations/:id')
  @Requires('team:edit')
  @HttpCode(HttpStatus.NO_CONTENT)
  revokeInvitation(
    @CurrentMember() member: Member,
    @Param('id', { schema: idSchema }) id: string,
  ): Promise<void> {
    return this.team.revokeInvitation(member, id);
  }

  @Put('own/job-title')
  @RequiresOffice()
  @HttpCode(HttpStatus.NO_CONTENT)
  changeOwnJobTitle(
    @CurrentMember() member: Member,
    @Body({ schema: jobTitleSchema }) input: JobTitleInput,
  ): Promise<void> {
    return this.team.changeOwnJobTitle(member, input);
  }

  @Put(':id')
  @Requires('team:edit')
  @HttpCode(HttpStatus.NO_CONTENT)
  changeAccess(
    @CurrentMember() member: Member,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: accessSchema }) input: AccessInput,
  ): Promise<void> {
    return this.team.changeAccess(member, id, input);
  }

  /** For a lost phone or computer. The person stays in the team and can sign in again. */
  @Post(':id/sign-out')
  @Requires('team:edit')
  @HttpCode(HttpStatus.NO_CONTENT)
  signOut(
    @CurrentMember() member: Member,
    @Param('id', { schema: idSchema }) id: string,
  ): Promise<void> {
    return this.team.signOut(member, id);
  }

  /** For a lost phone without recovery codes. The owner gives their own password again. */
  @GuessLimit()
  @Post(':id/two-step/reset')
  @Requires('team:edit')
  @HttpCode(HttpStatus.NO_CONTENT)
  resetTwoStep(
    @CurrentMember() member: Member,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: identitySchema }) input: IdentityInput,
  ): Promise<void> {
    return this.team.resetTwoStep(member, id, input);
  }

  @Delete(':id')
  @Requires('team:edit')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(
    @CurrentMember() member: Member,
    @Param('id', { schema: idSchema }) id: string,
  ): Promise<void> {
    return this.team.remove(member, id);
  }
}
