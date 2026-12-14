import {
  acceptInvitationSchema,
  invitationTokenSchema,
  loginSchema,
  registerSchema,
  type AcceptInvitationInput,
  type InvitationPreview,
  type LoginInput,
  type RegisterInput,
  type Session,
} from '@armoosa/contracts';
import { Body, Controller, Get, HttpCode, HttpStatus, Post, Req, Res } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { unauthenticated } from '../common/app-error.js';
import { deviceOf } from '../common/device.js';
import { CurrentClaims, Public } from './access.js';
import { AuthService } from './auth.service.js';
import { clearTokenCookies, readCookie, REFRESH_COOKIE, setTokenCookies } from './cookies.js';
import type { AccessClaims } from './tokens.js';

/** Passwords and invitation links can be guessed only a few times per minute. */
const GuessLimit = () => Throttle({ default: { limit: 10, ttl: 60_000 } });

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @GuessLimit()
  @Post('login')
  @HttpCode(HttpStatus.NO_CONTENT)
  async login(
    @Body({ schema: loginSchema }) input: LoginInput,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    setTokenCookies(response, await this.auth.login(input, deviceOf(request)));
  }

  @Public()
  @GuessLimit()
  @Post('register')
  @HttpCode(HttpStatus.NO_CONTENT)
  async register(
    @Body({ schema: registerSchema }) input: RegisterInput,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    setTokenCookies(response, await this.auth.register(input, deviceOf(request)));
  }

  @Public()
  @Post('refresh')
  @HttpCode(HttpStatus.NO_CONTENT)
  async refresh(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    const token = readCookie(request, REFRESH_COOKIE);
    if (token === undefined) {
      throw unauthenticated();
    }
    setTokenCookies(response, await this.auth.refresh(token));
  }

  @Public()
  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  async logout(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    const token = readCookie(request, REFRESH_COOKIE);
    clearTokenCookies(response);
    if (token !== undefined) {
      await this.auth.logout(token);
    }
  }

  @Get('session')
  session(@CurrentClaims() { userId, sessionId }: AccessClaims): Promise<Session> {
    return this.auth.session(userId, sessionId);
  }

  @Public()
  @GuessLimit()
  @Post('invitations/preview')
  @HttpCode(HttpStatus.OK)
  preview(
    @Body({ schema: invitationTokenSchema }) { token }: { token: string },
  ): Promise<InvitationPreview> {
    return this.auth.previewInvitation(token);
  }

  @Public()
  @GuessLimit()
  @Post('invitations/accept')
  @HttpCode(HttpStatus.NO_CONTENT)
  async accept(
    @Body({ schema: acceptInvitationSchema }) input: AcceptInvitationInput,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    setTokenCookies(response, await this.auth.acceptInvitation(input, deviceOf(request)));
  }
}
