import { Body, Controller, Delete, Get, HttpCode, Inject, Param, ParseUUIDPipe, Post, Req, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { CookieOptions, Request, Response } from 'express';
import { Me, Principal, Public } from '../access/decorators.js';
import { forbidden } from '../common/errors.js';
import { SensitiveRateLimit } from '../common/rate-limit.guard.js';
import { ENV, type Env } from '../config/env.js';
import type { ClientApp } from '../generated/prisma/client.js';
import {
  AccessTokenDto,
  ChangePasswordDto,
  ClientDto,
  ConfirmPasswordDto,
  ForgotPasswordDto,
  InvitationDto,
  LoginDto,
  LoginResultDto,
  MeDto,
  MfaCodeDto,
  MfaDisableDto,
  MfaSetupDto,
  MfaVerifyDto,
  RecoveryCodesDto,
  SessionDto,
  SetPasswordDto,
  TokenDto,
} from './auth.dto.js';
import { AuthService } from './auth.service.js';
import { MfaService } from './mfa.service.js';
import { type IssuedSession, SessionService } from './session.service.js';

/** Separate names let someone use both applications in one browser. */
export const refreshCookieName = (client: ClientApp) => `sw_refresh_${client.toLowerCase()}`;

@ApiTags('Authentication')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly mfa: MfaService,
    private readonly sessions: SessionService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  @Public() @SensitiveRateLimit() @Post('login') @HttpCode(200)
  async login(@Body() dto: LoginDto, @Res({ passthrough: true }) res: Response): Promise<LoginResultDto> {
    const outcome = await this.auth.login(dto.email, dto.password, dto.client);
    if ('challengeToken' in outcome) return { status: 'mfa_required', challengeToken: outcome.challengeToken };
    return { status: 'authenticated', ...this.deliver(res, dto.client, outcome.session) };
  }

  @Public() @SensitiveRateLimit() @Post('mfa/verify') @HttpCode(200)
  async verifyMfa(@Body() dto: MfaVerifyDto, @Res({ passthrough: true }) res: Response): Promise<AccessTokenDto> {
    const { session, client } = await this.auth.completeMfa(dto.challengeToken, dto.code);
    return this.deliver(res, client, session);
  }

  /** Exchanges the refresh cookie for a new access token, and rotates the cookie. */
  @Public() @Post('refresh') @HttpCode(200)
  async refresh(
    @Body() dto: ClientDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AccessTokenDto> {
    this.assertKnownOrigin(req);
    return this.deliver(res, dto.client, await this.sessions.refresh(readCookie(req, dto.client), dto.client));
  }

  @Public() @Post('logout') @HttpCode(204)
  async logout(@Body() dto: ClientDto, @Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<void> {
    this.assertKnownOrigin(req);
    res.clearCookie(refreshCookieName(dto.client), this.cookieOptions());
    await this.sessions.revokeByToken(readCookie(req, dto.client));
  }

  @Public() @SensitiveRateLimit() @Post('password/forgot') @HttpCode(202)
  forgot(@Body() dto: ForgotPasswordDto): void {
    // Not awaited: the response time must not reveal whether the account exists.
    void this.auth.requestReset(dto.email).catch(() => undefined);
  }

  @Public() @SensitiveRateLimit() @Post('password/reset') @HttpCode(204)
  async reset(@Body() dto: SetPasswordDto): Promise<void> {
    await this.auth.resetPassword(dto.token, dto.password);
  }

  @Public() @SensitiveRateLimit() @Post('invitations/lookup') @HttpCode(200)
  lookupInvitation(@Body() dto: TokenDto): Promise<InvitationDto> {
    return this.auth.describeInvitation(dto.token);
  }

  @Public() @SensitiveRateLimit() @Post('invitations/accept') @HttpCode(204)
  async acceptInvitation(@Body() dto: SetPasswordDto): Promise<void> {
    await this.auth.acceptInvitation(dto.token, dto.password);
  }

  @Get('me')
  me(@Me() me: Principal): Promise<MeDto> {
    return this.auth.me(me);
  }

  @SensitiveRateLimit() @Post('password/change') @HttpCode(204)
  async changePassword(@Me() me: Principal, @Body() dto: ChangePasswordDto): Promise<void> {
    await this.auth.changePassword(me, dto.currentPassword, dto.newPassword);
  }

  @SensitiveRateLimit() @Post('mfa/setup') @HttpCode(200)
  setupMfa(@Me() me: Principal, @Body() dto: ConfirmPasswordDto): Promise<MfaSetupDto> {
    return this.mfa.begin(me, dto.password);
  }

  @SensitiveRateLimit() @Post('mfa/enable') @HttpCode(200)
  enableMfa(@Me() me: Principal, @Body() dto: MfaCodeDto): Promise<RecoveryCodesDto> {
    return this.mfa.enable(me, dto.code);
  }

  @SensitiveRateLimit() @Post('mfa/disable') @HttpCode(204)
  async disableMfa(@Me() me: Principal, @Body() dto: MfaDisableDto): Promise<void> {
    await this.mfa.disable(me, dto.password, dto.code);
  }

  @Get('sessions')
  async listSessions(@Me() me: Principal): Promise<SessionDto[]> {
    return (await this.auth.listSessions(me)).map((s) => ({ ...s, current: s.id === me.sessionId }));
  }

  @Delete('sessions/:id') @HttpCode(204)
  async revokeSession(@Me() me: Principal, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.auth.revokeOwnSession(me, id);
  }

  private deliver(res: Response, client: ClientApp, session: IssuedSession): AccessTokenDto {
    res.cookie(refreshCookieName(client), session.refreshToken, {
      ...this.cookieOptions(),
      expires: session.refreshExpiresAt,
    });
    return { accessToken: session.accessToken, expiresIn: session.expiresIn };
  }

  private cookieOptions(): CookieOptions {
    return { httpOnly: true, sameSite: 'strict', secure: this.env.NODE_ENV === 'production', path: '/api/v1/auth' };
  }

  /** Defence in depth beside SameSite=Strict, for the routes that act on a cookie alone. */
  private assertKnownOrigin(req: Request) {
    const origin = req.get('origin');
    if (origin && origin !== this.env.WORKSPACE_URL && origin !== this.env.ADMIN_URL) throw forbidden();
  }
}

const readCookie = (req: Request, client: ClientApp) =>
  (req.cookies as Record<string, string | undefined>)[refreshCookieName(client)];
