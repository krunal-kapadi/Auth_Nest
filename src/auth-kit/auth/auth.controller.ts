import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  Res,
  UseGuards,
  UsePipes,
} from '@nestjs/common';
import {
  ApiAcceptedResponse,
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiBody,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import type { CookieOptions, Request, Response } from 'express';
import { randomBytes } from 'node:crypto';
import { AUTH_KIT_OPTIONS } from '../auth-kit.constants';
import type { ResolvedAuthKitOptions } from '../auth-kit.options';
import { CurrentUser } from '../decorators/current-user.decorator';
import { Public } from '../decorators/public.decorator';
import { AuthErrorCode } from '../errors/auth-error-code.enum';
import { AuthException } from '../errors/auth.exception';
import { ErrorResponseDto } from '../errors/error-response.dto';
import { CsrfGuard } from '../guards/csrf.guard';
import { JwtAuthGuard } from '../guards/jwt-auth.guard';
import { I18nService } from '../i18n/i18n.service';
import { DynamicRegisterPipe } from '../pipes/dynamic-register.pipe';
import { CaptchaService } from '../security/captcha.service';
import { IdentifierNormalizer } from '../security/identifier-normalizer.service';
import { LockoutService } from '../security/lockout.service';
import { type SessionMeta, SessionsService } from '../sessions/sessions.service';
import type { AuthenticatedRequest } from '../strategies/jwt.strategy';
import type { BaseUser } from '../users/base-user.entity';
import { UsersService } from '../users/users.service';
import { AuthService } from './auth.service';
import {
  LoginResponseDto,
  MeResponseDto,
  MessageResponseDto,
  RegisterResponseDto,
  SessionsListResponseDto,
} from './dto/auth-responses.dto';
import { ChangeEmailDto } from './dto/change-email.dto';
import { ChangePasswordDto } from './dto/change-password.dto';
import { ConfirmChangeEmailDto } from './dto/confirm-change-email.dto';
import { DeleteAccountDto } from './dto/delete-account.dto';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { LoginDto } from './dto/login.dto';
import { RefreshDto } from './dto/refresh.dto';
import { BaseRegisterDto } from './dto/register.dto';
import { ResendOtpDto } from './dto/resend-otp.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { VerifyAccountDto } from './dto/verify-account.dto';

@ApiTags('Auth')
@Controller('auth')
@UseGuards(ThrottlerGuard, CsrfGuard, JwtAuthGuard)
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly usersService: UsersService,
    private readonly sessionsService: SessionsService,
    private readonly captchaService: CaptchaService,
    private readonly lockoutService: LockoutService,
    private readonly normalizer: IdentifierNormalizer,
    private readonly i18n: I18nService,
    @Inject(AUTH_KIT_OPTIONS)
    private readonly options: ResolvedAuthKitOptions,
  ) { }

@Public()
@Get('csrf')
@Header('Cache-Control', 'no-store')
@ApiOperation({ summary: 'Issue a CSRF token cookie for cookie delivery mode' })
@ApiOkResponse({ schema: { properties: { csrfToken: { type: 'string' } } } })
getCsrfToken(@Res({ passthrough: true }) res: Response): { csrfToken: string } {
  const csrfToken = this.issueCsrfCookie(res);
  return { csrfToken };
}

@Public()
@Post('register')
@Throttle({ default: { limit: 10, ttl: 60_000 } })
@HttpCode(HttpStatus.ACCEPTED)
@Header('Cache-Control', 'no-store')
@UsePipes(DynamicRegisterPipe)
@ApiOperation({ summary: 'Register a new user account' })
@ApiBody({ type: BaseRegisterDto })
@ApiAcceptedResponse({ type: RegisterResponseDto })
@ApiBadRequestResponse({ type: ErrorResponseDto })
async register(
  @Body() dto: Record<string, unknown>,
  @Req() req: Request,
): Promise < RegisterResponseDto > {
  await this.captchaService.verifyIfRequired('register', req);
  return this.authService.register(
    dto as unknown as BaseRegisterDto,
    this.i18n.resolveLocale(req),
  );
}

@Public()
@Post('verify-account')
@HttpCode(HttpStatus.OK)
@Header('Cache-Control', 'no-store')
@ApiOperation({ summary: 'Verify user account with email and OTP' })
@ApiOkResponse({ type: MessageResponseDto })
@ApiBadRequestResponse({ type: ErrorResponseDto })
@ApiTooManyRequestsResponse({ type: ErrorResponseDto })
async verifyAccount(
  @Body() dto: VerifyAccountDto,
  @Req() req: Request,
): Promise < MessageResponseDto > {
  return this.authService.verifyAccount(dto, this.i18n.resolveLocale(req));
}

@Public()
@Post('resend-otp')
@Throttle({ default: { limit: 5, ttl: 60_000 } })
@HttpCode(HttpStatus.ACCEPTED)
@Header('Cache-Control', 'no-store')
@ApiOperation({ summary: 'Resend account verification OTP' })
@ApiAcceptedResponse({ type: MessageResponseDto })
@ApiBadRequestResponse({ type: ErrorResponseDto })
@ApiTooManyRequestsResponse({ type: ErrorResponseDto })
async resendOtp(@Body() dto: ResendOtpDto, @Req() req: Request): Promise < MessageResponseDto > {
  await this.captchaService.verifyIfRequired('resend-otp', req);
  return this.authService.resendOtp(dto, this.i18n.resolveLocale(req));
}

@Public()
  @Post('login')
@Throttle({ default: { limit: 15, ttl: 60_000 } })
@HttpCode(HttpStatus.OK)
@Header('Cache-Control', 'no-store')
@ApiOperation({ summary: 'Authenticate user and issue access and refresh tokens' })
@ApiOkResponse({ type: LoginResponseDto })
@ApiBadRequestResponse({ type: ErrorResponseDto })
@ApiUnauthorizedResponse({ type: ErrorResponseDto })
@ApiForbiddenResponse({ type: ErrorResponseDto })
async login(
  @Body() dto: LoginDto,
  @Req() req: Request,
  @Res({ passthrough: true }) res: Response,
): Promise < LoginResponseDto > {
  let normalized = dto.identifier;
  try {
    normalized = this.normalizer.normalizeIdentifier(dto.identifier);
  } catch {
    // Keep raw identifier for adaptive captcha lookup
  }
    const adaptive = await this.lockoutService.requiresAdaptiveCaptcha(normalized);
  await this.captchaService.verifyIfRequired('login', req, adaptive);

    const result = await this.authService.login(
      dto,
      this.extractMeta(req),
      this.i18n.resolveLocale(req),
    );
    return this.deliverTokens(res, result);
  }

  @Public()
@Post('refresh')
@HttpCode(HttpStatus.OK)
@Header('Cache-Control', 'no-store')
@ApiOperation({ summary: 'Rotate refresh token and issue new token pair' })
@ApiOkResponse({ type: LoginResponseDto })
@ApiUnauthorizedResponse({ type: ErrorResponseDto })
async refresh(
  @Body() dto: RefreshDto,
  @Req() req: Request,
  @Res({ passthrough: true }) res: Response,
): Promise < LoginResponseDto > {
  const token =
    dto.refreshToken ?? this.extractCookie(req, this.options.delivery.cookie.refreshName);
  if(!token) {
    throw new AuthException(AuthErrorCode.AUTH_TOKEN_MISSING, {
      message: 'Refresh token is missing',
    });
  }

    const result = await this.authService.refresh(token, this.extractMeta(req));
return this.deliverTokens(res, result);
  }

@Post('logout')
@HttpCode(HttpStatus.NO_CONTENT)
@Header('Cache-Control', 'no-store')
@ApiBearerAuth()
@ApiOperation({ summary: 'Revoke current session' })
@ApiNoContentResponse()
@ApiUnauthorizedResponse({ type: ErrorResponseDto })
async logout(
  @CurrentUser() user: BaseUser,
  @Req() req: AuthenticatedRequest,
  @Res({ passthrough: true }) res: Response,
): Promise < void> {
  await this.authService.logout(user, req.authContext);
  this.clearAuthCookies(res);
}

@Post('logout-all')
@HttpCode(HttpStatus.NO_CONTENT)
@Header('Cache-Control', 'no-store')
@ApiBearerAuth()
@ApiOperation({ summary: 'Revoke all sessions for the current user' })
@ApiNoContentResponse()
@ApiUnauthorizedResponse({ type: ErrorResponseDto })
async logoutAll(
  @CurrentUser() user: BaseUser,
  @Req() req: AuthenticatedRequest,
  @Res({ passthrough: true }) res: Response,
): Promise < void> {
  await this.authService.logoutAll(user, req.authContext);
  this.clearAuthCookies(res);
}

@Get('me')
@Header('Cache-Control', 'no-store')
@ApiBearerAuth()
@ApiOperation({ summary: 'Get authenticated user profile' })
@ApiOkResponse({ type: MeResponseDto })
@ApiUnauthorizedResponse({ type: ErrorResponseDto })
me(@CurrentUser() user: BaseUser): MeResponseDto {
  return {
    user: this.usersService.serialize(user),
  };
}

@Get('sessions')
@Header('Cache-Control', 'no-store')
@ApiBearerAuth()
@ApiOperation({ summary: 'List active sessions for current user' })
@ApiOkResponse({ type: SessionsListResponseDto })
@ApiUnauthorizedResponse({ type: ErrorResponseDto })
async listSessions(@CurrentUser() user: BaseUser): Promise < SessionsListResponseDto > {
  const sessions = await this.sessionsService.listActiveSessions(user.id);
  return { sessions };
}

@Delete('sessions/:id')
@HttpCode(HttpStatus.NO_CONTENT)
@Header('Cache-Control', 'no-store')
@ApiBearerAuth()
@ApiOperation({ summary: 'Revoke a specific session by id' })
@ApiNoContentResponse()
@ApiNotFoundResponse({ type: ErrorResponseDto })
@ApiUnauthorizedResponse({ type: ErrorResponseDto })
async revokeSession(
  @CurrentUser() user: BaseUser,
  @Param('id', ParseUUIDPipe) sessionId: string,
): Promise < void> {
  await this.sessionsService.revokeSessionById(user.id, sessionId);
}

@Public()
@Post('forgot-password')
@Throttle({ default: { limit: 5, ttl: 60_000 } })
@HttpCode(HttpStatus.ACCEPTED)
@Header('Cache-Control', 'no-store')
@ApiOperation({ summary: 'Request a password reset OTP' })
@ApiAcceptedResponse({ type: MessageResponseDto })
@ApiBadRequestResponse({ type: ErrorResponseDto })
@ApiTooManyRequestsResponse({ type: ErrorResponseDto })
async forgotPassword(
  @Body() dto: ForgotPasswordDto,
  @Req() req: Request,
): Promise < MessageResponseDto > {
  await this.captchaService.verifyIfRequired('forgot-password', req);
  return this.authService.forgotPassword(dto, this.i18n.resolveLocale(req));
}

@Public()
@Post('reset-password')
@HttpCode(HttpStatus.OK)
@Header('Cache-Control', 'no-store')
@ApiOperation({ summary: 'Reset password with OTP and revoke all sessions' })
@ApiOkResponse({ type: MessageResponseDto })
@ApiBadRequestResponse({ type: ErrorResponseDto })
@ApiTooManyRequestsResponse({ type: ErrorResponseDto })
async resetPassword(
  @Body() dto: ResetPasswordDto,
  @Req() req: Request,
): Promise < MessageResponseDto > {
  return this.authService.resetPassword(dto, this.i18n.resolveLocale(req));
}

@Post('change-password')
@HttpCode(HttpStatus.OK)
@Header('Cache-Control', 'no-store')
@ApiBearerAuth()
@ApiOperation({ summary: 'Change password for authenticated user' })
@ApiOkResponse({ type: MessageResponseDto })
@ApiBadRequestResponse({ type: ErrorResponseDto })
@ApiUnauthorizedResponse({ type: ErrorResponseDto })
async changePassword(
  @CurrentUser() user: BaseUser,
  @Body() dto: ChangePasswordDto,
  @Req() req: AuthenticatedRequest,
): Promise < MessageResponseDto > {
  return this.authService.changePassword(
    user,
    dto,
    req.authContext,
    this.i18n.resolveLocale(req),
  );
}

@Post('change-email')
@HttpCode(HttpStatus.ACCEPTED)
@Header('Cache-Control', 'no-store')
@ApiBearerAuth()
@ApiOperation({ summary: 'Request email change (sends OTP to new email)' })
@ApiAcceptedResponse({ type: MessageResponseDto })
@ApiBadRequestResponse({ type: ErrorResponseDto })
@ApiTooManyRequestsResponse({ type: ErrorResponseDto })
@ApiUnauthorizedResponse({ type: ErrorResponseDto })
async changeEmail(
  @CurrentUser() user: BaseUser,
  @Body() dto: ChangeEmailDto,
  @Req() req: Request,
): Promise < MessageResponseDto > {
  return this.authService.changeEmail(user, dto, this.i18n.resolveLocale(req));
}

@Post('change-email/confirm')
@HttpCode(HttpStatus.OK)
@Header('Cache-Control', 'no-store')
@ApiBearerAuth()
@ApiOperation({ summary: 'Confirm email change with OTP' })
@ApiOkResponse({ type: MessageResponseDto })
@ApiBadRequestResponse({ type: ErrorResponseDto })
@ApiConflictResponse({ type: ErrorResponseDto })
@ApiTooManyRequestsResponse({ type: ErrorResponseDto })
@ApiUnauthorizedResponse({ type: ErrorResponseDto })
async confirmChangeEmail(
  @CurrentUser() user: BaseUser,
  @Body() dto: ConfirmChangeEmailDto,
  @Req() req: AuthenticatedRequest,
): Promise < MessageResponseDto > {
  return this.authService.confirmChangeEmail(
    user,
    dto,
    req.authContext,
    this.i18n.resolveLocale(req),
  );
}

@Delete('account')
@HttpCode(HttpStatus.NO_CONTENT)
@Header('Cache-Control', 'no-store')
@ApiBearerAuth()
@ApiOperation({ summary: 'Soft-delete user account (GDPR)' })
@ApiNoContentResponse()
@ApiBadRequestResponse({ type: ErrorResponseDto })
@ApiUnauthorizedResponse({ type: ErrorResponseDto })
async deleteAccount(
  @CurrentUser() user: BaseUser,
  @Body() dto: DeleteAccountDto,
  @Req() req: AuthenticatedRequest,
  @Res({ passthrough: true }) res: Response,
): Promise < void> {
  await this.authService.deleteAccount(
    user,
    dto,
    req.authContext,
    this.i18n.resolveLocale(req),
  );
  this.clearAuthCookies(res);
}

  private deliverTokens(res: Response, result: LoginResponseDto): LoginResponseDto {
      if (this.options.delivery.mode === 'cookie') {
        if (result.accessToken) {
          res.cookie(
            this.options.delivery.cookie.accessName,
            result.accessToken,
            this.accessCookieOptions(),
          );
        }
        if (result.refreshToken) {
          res.cookie(
            this.options.delivery.cookie.refreshName,
            result.refreshToken,
            this.refreshCookieOptions(),
          );
        }
        this.issueCsrfCookie(res);
        return {
          tokenType: 'Bearer',
          expiresIn: result.expiresIn,
          user: result.user,
        };
      }

      return result;
    }

  private clearAuthCookies(res: Response): void {
  if (this.options.delivery.mode === 'cookie') {
    res.clearCookie(this.options.delivery.cookie.accessName, this.accessCookieOptions());
    res.clearCookie(this.options.delivery.cookie.refreshName, this.refreshCookieOptions());
    res.clearCookie(this.options.delivery.cookie.csrfName, this.csrfCookieOptions());
  }
}

  private issueCsrfCookie(res: Response): string {
const token = randomBytes(32).toString('hex');
res.cookie(this.options.delivery.cookie.csrfName, token, this.csrfCookieOptions());
return token;
  }

  private csrfCookieOptions(): CookieOptions {
return {
  httpOnly: false,
  secure: this.options.delivery.cookie.secure,
  sameSite: this.options.delivery.cookie.sameSite,
  domain: this.options.delivery.cookie.domain,
  path: '/',
};
  }

  private accessCookieOptions(): CookieOptions {
return {
  httpOnly: true,
  secure: this.options.delivery.cookie.secure,
  sameSite: this.options.delivery.cookie.sameSite,
  domain: this.options.delivery.cookie.domain,
  path: this.options.delivery.cookie.accessPath,
};
  }

  private refreshCookieOptions(): CookieOptions {
return {
  httpOnly: true,
  secure: this.options.delivery.cookie.secure,
  sameSite: this.options.delivery.cookie.sameSite,
  domain: this.options.delivery.cookie.domain,
  path: this.options.delivery.cookie.refreshPath,
};
  }

  private extractCookie(req: Request, name: string): string | undefined {
    const raw = req.headers.cookie;
    if (!raw) {
      return undefined;
    }
    for (const part of raw.split(';')) {
      const [k, ...rest] = part.trim().split('=');
      if (k === name) {
        return decodeURIComponent(rest.join('='));
      }
    }
    return undefined;
  }

  private extractMeta(req: Request): SessionMeta {
  const ua = req.headers['user-agent'];
  return {
    userAgent: typeof ua === 'string' ? ua.slice(0, 512) : null,
    ip: req.ip ?? null,
  };
}
}
