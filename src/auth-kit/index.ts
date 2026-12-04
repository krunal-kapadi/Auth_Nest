export { AuthKitModule } from './auth-kit.module';
export {
  AUTH_CAPTCHA_VERIFIER,
  AUTH_KEY_PROVIDER,
  AUTH_KIT_OPTIONS,
  AUTH_KV_STORE,
  AUTH_MAIL_PROVIDER,
  AUTH_PASSWORD_BREACH_CHECKER,
  AUTH_REDIS_CLIENT,
  AUTH_REGISTER_DTO,
  AUTH_TEMPLATE_RENDERER,
  AUTH_USER_ENTITY,
  AUTH_USER_REPOSITORY,
  AUTH_VERIFICATION_STRATEGY,
} from './auth-kit.constants';
export {
  type AuthKitHooks,
  type AuthKitModuleAsyncOptions,
  type AuthKitOptions,
  DEFAULT_FEATURES,
  DEFAULT_RESERVED_USERNAMES,
  type FeatureFlags,
  type JwtAlgorithm,
  type LoginIdentifier,
  type MailOptions,
  type MailSmtpOptions,
  type MailWorkerMode,
  mergeWithDefaults,
  type PasswordOptions,
  type PhoneOptions,
  type RedisFallbackMode,
  type ResolvedAuthKitOptions,
  type TokenDeliveryMode,
  type UsernameOptions,
} from './auth-kit.options';
export { AuthController } from './auth/auth.controller';
export { AuthService } from './auth/auth.service';
export {
  ActiveSessionDto,
  LoginResponseDto,
  MeResponseDto,
  MessageResponseDto,
  RegisterResponseDto,
  SessionsListResponseDto,
  UserProfileDto,
} from './auth/dto/auth-responses.dto';
export { ChangeEmailDto } from './auth/dto/change-email.dto';
export { ChangePasswordDto } from './auth/dto/change-password.dto';
export { ConfirmChangeEmailDto } from './auth/dto/confirm-change-email.dto';
export { DeleteAccountDto } from './auth/dto/delete-account.dto';
export { ForgotPasswordDto } from './auth/dto/forgot-password.dto';
export { LoginDto } from './auth/dto/login.dto';
export { RefreshDto } from './auth/dto/refresh.dto';
export { BaseRegisterDto } from './auth/dto/register.dto';
export { ResendOtpDto } from './auth/dto/resend-otp.dto';
export { ResetPasswordDto } from './auth/dto/reset-password.dto';
export { VerifyAccountDto } from './auth/dto/verify-account.dto';
export {
  envValidationSchema,
  type ValidatedEnv,
  validateAuthKitOptions,
  validateEnv,
} from './config/env.validation';
export { createPinoParams, PINO_REDACT_PATHS } from './config/pino-logger.config';
export {
  AuthKitNamingStrategy,
  type AuthKitTableNames,
  getAuthKitTableNames,
} from './database/auth-kit-naming.strategy';
export { CurrentUser } from './decorators/current-user.decorator';
export { IS_PUBLIC_KEY, Public } from './decorators/public.decorator';
export {
  AUTH_EVENTS,
  type PasswordChangedEvent,
  type PasswordResetEvent,
  type UserDeletedEvent,
  type UserLoggedInEvent,
  type UserNewDeviceLoginEvent,
  type UserRegisteredEvent,
  type UserVerifiedEvent,
} from './events/auth-events';
export { I18nService } from './i18n/i18n.service';
export { AUTH_ERROR_STATUS, AuthErrorCode } from './errors/auth-error-code.enum';
export { AuthException, type AuthExceptionOptions } from './errors/auth.exception';
export { ErrorResponseDto, SuccessEnvelopeDto } from './errors/error-response.dto';
export { AuthExceptionFilter, type ErrorEnvelope } from './filters/auth-exception.filter';
export { CsrfGuard } from './guards/csrf.guard';
export { JwtAuthGuard } from './guards/jwt-auth.guard';
export { HealthController } from './health/health.controller';
export { HealthCheckComponentDto, HealthResponseDto } from './health/health.dto';
export { RequestIdMiddleware, type RequestWithId } from './interceptors/request-id.middleware';
export {
  ResponseEnvelopeInterceptor,
  type SuccessEnvelope,
} from './interceptors/response-envelope.interceptor';
export { AuthKitInit1700000000000 } from './migrations/1700000000000-auth-kit-init';
export { AuthKitUsers1700000001000 } from './migrations/1700000001000-auth-kit-users';
export { AuthKitRefreshTokens1700000003000 } from './migrations/1700000003000-auth-kit-refresh-tokens';
export { AuthKitLoginAttempts1700000004000 } from './migrations/1700000004000-auth-kit-login-attempts';
export { createAuthValidationPipe } from './pipes/auth-validation.pipe';
export { DynamicRegisterPipe } from './pipes/dynamic-register.pipe';
export {
  type BullBoardOptions,
  createBullBoardBasicAuthMiddleware,
  setupAuthKitBullBoard,
} from './mail/bull-board.helper';
export { HandlebarsTemplateRenderer } from './mail/handlebars-template.renderer';
export { ResendMailProvider } from './mail/adapters/resend-mail.provider';
export { SendGridMailProvider } from './mail/adapters/sendgrid-mail.provider';
export { SesMailProvider, type SesSenderClient } from './mail/adapters/ses-mail.provider';
export { type MailProvider, type SendMailPayload } from './mail/mail-provider.interface';
export { AuthKitMailModule } from './mail/mail.module';
export { MailProcessorService } from './mail/mail-processor.service';
export { MailQueueService } from './mail/mail-queue.service';
export { MailWorkerService } from './mail/mail-worker.service';
export { type MailJobData, type MailTemplateName } from './mail/mail.types';
export { SmtpMailProvider } from './mail/smtp-mail.provider';
export { type RenderedMail, type TemplateRenderer } from './mail/template-renderer.interface';
export { type OtpPurpose, OtpService } from './otp/otp.service';
export { type KeyValueStore } from './redis/key-value-store.interface';
export { MemoryKvStore } from './redis/memory-kv.store';
export { RedisKvStore } from './redis/redis-kv.store';
export { AuthKitRedisModule } from './redis/redis.module';
export {
  type CaptchaVerificationInput,
  type CaptchaVerifier,
} from './security/captcha-verifier.interface';
export {
  CaptchaService,
  HCaptchaVerifier,
  TurnstileCaptchaVerifier,
} from './security/captcha.service';
export {
  type DeviceInfo,
  DeviceFingerprintService,
} from './security/device-fingerprint.service';
export {
  DEFAULT_DISPOSABLE_DOMAINS,
  DisposableEmailService,
} from './security/disposable-email.service';
export { HibpPasswordBreachChecker } from './security/hibp-password-breach.checker';
export { IdentifierNormalizer } from './security/identifier-normalizer.service';
export { KvThrottlerStorage } from './security/kv-throttler.storage';
export { type LockoutCheckResult, LockoutService } from './security/lockout.service';
export { LoginAttempt } from './security/login-attempt.entity';
export { type PasswordBreachChecker } from './security/password-breach-checker.interface';
export { PasswordHasher } from './security/password-hasher.service';
export { PasswordPolicyService } from './security/password-policy.service';
export {
  applyAuthKitSecurity,
  type AuthKitHttpSecurityOptions,
} from './security/security-middleware.helper';
export {
  seedAdmin,
  type SeedAdminInput,
  type SeedAdminResult,
} from './seed/seed-admin';
export {
  type ActiveSessionInfo,
  type IssuedSessionTokens,
  type SessionMeta,
  SessionsService,
} from './sessions/sessions.service';
export { type AuthenticatedRequest, type AuthSessionContext, JwtStrategy } from './strategies/jwt.strategy';
export { type AuthKitSwaggerOptions, registerAuthKitSwagger } from './swagger/register-swagger.helper';
export { RefreshToken } from './tokens/refresh-token.entity';
export { TokenCleanupService } from './tokens/token-cleanup.service';
export {
  type AccessTokenPayload,
  type RefreshTokenPayload,
  type SignedAccessToken,
  type SignedRefreshToken,
  TokenService,
} from './tokens/token.service';
export { AccountPurgeService } from './users/account-purge.service';
export { BaseUser, DefaultUser } from './users/base-user.entity';
export { type UserProfile, UsersService } from './users/users.service';
export { OtpVerificationStrategy } from './verification/otp-verification.strategy';
export { type VerificationStrategy } from './verification/verification-strategy.interface';
