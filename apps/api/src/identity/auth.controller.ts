import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiTooManyRequestsResponse,
} from '@nestjs/swagger';
import type { Request } from 'express';
import { AppConfigService } from '../config/app-config.service.js';
import { readRequestMeta } from '../common/http/request-meta.js';
import { MockVerificationDeliveryAdapter } from '../integrations/mock-verification-delivery.adapter.js';
import { AuthService } from './auth.service.js';
import type { AuthenticatedUser } from './auth-user.js';
import { CurrentUser } from './decorators/current-user.decorator.js';
import { Public } from './decorators/public.decorator.js';
import { AuthTokensDto, SessionSummaryDto } from './dto/auth-response.dto.js';
import { ChangePasswordDto } from './dto/change-password.dto.js';
import { LoginDto } from './dto/login.dto.js';
import { RefreshDto } from './dto/refresh.dto.js';
import { RegisterDto } from './dto/register.dto.js';
import { ConfirmVerificationDto, RequestVerificationDto } from './dto/verify.dto.js';
import { RateLimitService } from './rate-limit.service.js';
import { SessionService } from './session.service.js';
import { VerificationService } from './verification.service.js';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly sessions: SessionService,
    private readonly verification: VerificationService,
    private readonly rateLimit: RateLimitService,
    private readonly config: AppConfigService,
    private readonly mockOutbox: MockVerificationDeliveryAdapter,
  ) {}

  @Public()
  @Post('register')
  @ApiOperation({ summary: 'Register a new account with the default TOURIST role' })
  @ApiOkResponse({ type: AuthTokensDto })
  @ApiTooManyRequestsResponse({ description: 'Too many authentication attempts' })
  register(@Body() dto: RegisterDto, @Req() request: Request): Promise<AuthTokensDto> {
    return this.authService.register(dto, readRequestMeta(request));
  }

  @Public()
  @Post('login')
  @HttpCode(200)
  @ApiOperation({ summary: 'Authenticate with email or phone and password' })
  @ApiOkResponse({ type: AuthTokensDto })
  login(@Body() dto: LoginDto, @Req() request: Request): Promise<AuthTokensDto> {
    return this.authService.login(dto, readRequestMeta(request));
  }

  @Public()
  @Post('refresh')
  @HttpCode(200)
  @ApiOperation({ summary: 'Rotate a refresh token and issue a new access token' })
  @ApiOkResponse({ type: AuthTokensDto })
  @ApiTooManyRequestsResponse({ description: 'Too many authentication attempts' })
  async refresh(@Body() dto: RefreshDto, @Req() request: Request): Promise<AuthTokensDto> {
    const meta = readRequestMeta(request);
    await this.rateLimit.consume('refresh', meta.ip, 'refresh');
    return this.sessions.rotate(dto.refreshToken, meta);
  }

  @Post('change-password')
  @HttpCode(200)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Change the signed-in user password and revoke existing sessions' })
  @ApiOkResponse({ type: AuthTokensDto })
  changePassword(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: ChangePasswordDto,
    @Req() request: Request,
  ): Promise<AuthTokensDto> {
    return this.authService.changePassword(user.id, dto, readRequestMeta(request));
  }

  @Post('logout')
  @HttpCode(204)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Revoke the current session family' })
  async logout(@CurrentUser() user: AuthenticatedUser, @Req() request: Request): Promise<void> {
    await this.sessions.revokeFamily(user.sessionFamilyId, user.id, readRequestMeta(request));
  }

  @Post('logout-all')
  @HttpCode(204)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Revoke every active session for the current user' })
  async logoutAll(@CurrentUser() user: AuthenticatedUser, @Req() request: Request): Promise<void> {
    await this.sessions.revokeAllForUser(user.id, readRequestMeta(request));
  }

  @Get('sessions')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'List active session families for the current user' })
  @ApiOkResponse({ type: SessionSummaryDto, isArray: true })
  async listSessions(@CurrentUser() user: AuthenticatedUser): Promise<SessionSummaryDto[]> {
    const sessions = await this.sessions.listActiveFamilies(user.id);
    return sessions.map((session) => ({
      id: session.id,
      createdAt: session.createdAt.toISOString(),
      lastUsedAt: session.lastUsedAt ? session.lastUsedAt.toISOString() : null,
      userAgent: session.userAgent,
    }));
  }

  @Delete('sessions/:sessionFamilyId')
  @HttpCode(204)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Revoke one session family belonging to the current user' })
  async revokeSession(
    @CurrentUser() user: AuthenticatedUser,
    @Param('sessionFamilyId', new ParseUUIDPipe()) sessionFamilyId: string,
    @Req() request: Request,
  ): Promise<void> {
    await this.sessions.revokeFamily(
      sessionFamilyId,
      user.id,
      readRequestMeta(request),
      'SESSION_REVOKED',
    );
  }

  @Post('verify/request')
  @HttpCode(200)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Send a verification code through the configured delivery adapter' })
  requestVerification(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: RequestVerificationDto,
  ): Promise<{ expiresAt: string }> {
    return this.verification.request(user.id, dto.channel);
  }

  @Post('verify/confirm')
  @HttpCode(204)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Confirm an email or phone verification code' })
  async confirmVerification(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: ConfirmVerificationDto,
  ): Promise<void> {
    await this.verification.confirm(user.id, dto.channel, dto.code);
  }

  @Public()
  @Get('verify/mock-outbox')
  @ApiOperation({
    summary: 'Development/test mock outbox. Disabled unless VERIFICATION_MOCK_OUTBOX_ENABLED=true.',
  })
  mockOutboxList(): unknown {
    if (!this.config.verificationMockOutboxEnabled || this.config.isProduction) {
      return { enabled: false, messages: [] };
    }
    return {
      enabled: true,
      provider: 'mock',
      limitation:
        'This is an in-process mock adapter. No email or SMS provider is integrated in Phase 2.',
      messages: this.mockOutbox.listOutbox().map((entry) => ({
        channel: entry.channel,
        destination: entry.destination,
        code: entry.code,
        expiresAt: entry.expiresAt.toISOString(),
        sentAt: entry.sentAt.toISOString(),
      })),
    };
  }
}
