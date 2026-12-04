import {
  type DynamicModule,
  Global,
  type MiddlewareConsumer,
  Module,
  type NestModule,
  type Provider,
  type Type,
} from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { ThrottlerModule } from '@nestjs/throttler';
import { DataSource, type Repository } from 'typeorm';
import {
  AUTH_CAPTCHA_VERIFIER,
  AUTH_KIT_OPTIONS,
  AUTH_PASSWORD_BREACH_CHECKER,
  AUTH_REGISTER_DTO,
  AUTH_USER_ENTITY,
  AUTH_USER_REPOSITORY,
  AUTH_VERIFICATION_STRATEGY,
} from './auth-kit.constants';
import {
  type AuthKitModuleAsyncOptions,
  type AuthKitOptions,
  mergeWithDefaults,
  type ResolvedAuthKitOptions,
} from './auth-kit.options';
import { AuthController } from './auth/auth.controller';
import { AuthService } from './auth/auth.service';
import { BaseRegisterDto } from './auth/dto/register.dto';
import { validateAuthKitOptions } from './config/env.validation';
import { CsrfGuard } from './guards/csrf.guard';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { HealthController } from './health/health.controller';
import { I18nService } from './i18n/i18n.service';
import { RequestIdMiddleware } from './interceptors/request-id.middleware';
import { AuthKitMailModule } from './mail/mail.module';
import { OtpService } from './otp/otp.service';
import { DynamicRegisterPipe } from './pipes/dynamic-register.pipe';
import { type KeyValueStore } from './redis/key-value-store.interface';
import { AUTH_KV_STORE } from './auth-kit.constants';
import { AuthKitRedisModule } from './redis/redis.module';
import {
  CaptchaService,
  HCaptchaVerifier,
  TurnstileCaptchaVerifier,
} from './security/captcha.service';
import type { CaptchaVerifier } from './security/captcha-verifier.interface';
import { DeviceFingerprintService } from './security/device-fingerprint.service';
import { DisposableEmailService } from './security/disposable-email.service';
import { HibpPasswordBreachChecker } from './security/hibp-password-breach.checker';
import { IdentifierNormalizer } from './security/identifier-normalizer.service';
import { KvThrottlerStorage } from './security/kv-throttler.storage';
import { LockoutService } from './security/lockout.service';
import type { PasswordBreachChecker } from './security/password-breach-checker.interface';
import { PasswordHasher } from './security/password-hasher.service';
import { PasswordPolicyService } from './security/password-policy.service';
import { SessionsService } from './sessions/sessions.service';
import { JwtStrategy } from './strategies/jwt.strategy';
import { TokenCleanupService } from './tokens/token-cleanup.service';
import { TokenService } from './tokens/token.service';
import { AccountPurgeService } from './users/account-purge.service';
import { type BaseUser, DefaultUser } from './users/base-user.entity';
import { UsersService } from './users/users.service';
import { OtpVerificationStrategy } from './verification/otp-verification.strategy';

function isConstructor<T>(val: Type<T> | T): val is Type<T> {
  return typeof val === 'function';
}

const CORE_PROVIDERS: Provider[] = [
  {
    provide: AUTH_USER_ENTITY,
    inject: [AUTH_KIT_OPTIONS],
    useFactory: (options: ResolvedAuthKitOptions): Type<BaseUser> =>
      options.userEntity ?? DefaultUser,
  },
  {
    provide: AUTH_REGISTER_DTO,
    inject: [AUTH_KIT_OPTIONS],
    useFactory: (options: ResolvedAuthKitOptions): Type<BaseRegisterDto> =>
      options.registerDto ?? BaseRegisterDto,
  },
  {
    provide: AUTH_USER_REPOSITORY,
    inject: [DataSource, AUTH_USER_ENTITY],
    useFactory: (dataSource: DataSource, userEntity: Type<BaseUser>): Repository<BaseUser> =>
      dataSource.getRepository(userEntity),
  },
  HibpPasswordBreachChecker,
  {
    provide: AUTH_PASSWORD_BREACH_CHECKER,
    inject: [AUTH_KIT_OPTIONS, ModuleRef, HibpPasswordBreachChecker],
    useFactory: async (
      options: ResolvedAuthKitOptions,
      moduleRef: ModuleRef,
      defaultChecker: HibpPasswordBreachChecker,
    ): Promise<PasswordBreachChecker> => {
      const custom = options.hibp.checker;
      if (!custom) {
        return defaultChecker;
      }
      return isConstructor(custom) ? moduleRef.create(custom) : custom;
    },
  },
  {
    provide: AUTH_CAPTCHA_VERIFIER,
    inject: [AUTH_KIT_OPTIONS, ModuleRef],
    useFactory: async (
      options: ResolvedAuthKitOptions,
      moduleRef: ModuleRef,
    ): Promise<CaptchaVerifier | null> => {
      const provider = options.captcha.provider;
      if (!provider) {
        return null;
      }
      if (provider === 'turnstile') {
        return new TurnstileCaptchaVerifier(
          options.captcha.secretKey ?? '',
          options.captcha.timeoutMs,
        );
      }
      if (provider === 'hcaptcha') {
        return new HCaptchaVerifier(
          options.captcha.secretKey ?? '',
          options.captcha.timeoutMs,
        );
      }
      return isConstructor(provider) ? moduleRef.create(provider) : provider;
    },
  },
  UsersService,
  AccountPurgeService,
  PasswordHasher,
  PasswordPolicyService,
  IdentifierNormalizer,
  LockoutService,
  DisposableEmailService,
  DeviceFingerprintService,
  I18nService,
  CaptchaService,
  KvThrottlerStorage,
  TokenService,
  TokenCleanupService,
  SessionsService,
  OtpService,
  OtpVerificationStrategy,
  {
    provide: AUTH_VERIFICATION_STRATEGY,
    useExisting: OtpVerificationStrategy,
  },
  JwtStrategy,
  JwtAuthGuard,
  CsrfGuard,
  DynamicRegisterPipe,
  AuthService,
];

@Global()
@Module({})
export class AuthKitModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RequestIdMiddleware).forRoutes('*');
  }

  static forRoot(options: AuthKitOptions): DynamicModule {
    const resolved = mergeWithDefaults(options);
    validateAuthKitOptions(resolved);

    return {
      module: AuthKitModule,
      imports: [
        EventEmitterModule.forRoot(),
        AuthKitRedisModule,
        AuthKitMailModule,
        ThrottlerModule.forRootAsync({
          inject: [AUTH_KIT_OPTIONS, AUTH_KV_STORE],
          useFactory: (opts: ResolvedAuthKitOptions, kv: KeyValueStore) => ({
            throttlers: [{ ttl: opts.throttle.ttlMs, limit: opts.throttle.limit }],
            storage: new KvThrottlerStorage(kv),
          }),
        }),
        PassportModule.register({ defaultStrategy: 'auth-kit-jwt' }),
        JwtModule.register({}),
      ],
      controllers: [HealthController, AuthController],
      providers: [
        {
          provide: AUTH_KIT_OPTIONS,
          useValue: resolved,
        },
        ...CORE_PROVIDERS,
      ],
      exports: [
        AUTH_KIT_OPTIONS,
        AUTH_USER_ENTITY,
        AUTH_USER_REPOSITORY,
        AUTH_REGISTER_DTO,
        AUTH_VERIFICATION_STRATEGY,
        AUTH_PASSWORD_BREACH_CHECKER,
        AUTH_CAPTCHA_VERIFIER,
        AuthKitRedisModule,
        AuthKitMailModule,
        UsersService,
        AccountPurgeService,
        PasswordHasher,
        PasswordPolicyService,
        IdentifierNormalizer,
        LockoutService,
        DisposableEmailService,
        DeviceFingerprintService,
        I18nService,
        CaptchaService,
        TokenService,
        SessionsService,
        OtpService,
        JwtAuthGuard,
        CsrfGuard,
      ],
    };
  }

  static forRootAsync(options: AuthKitModuleAsyncOptions): DynamicModule {
    return {
      module: AuthKitModule,
      imports: [
        ...(options.imports ?? []),
        EventEmitterModule.forRoot(),
        AuthKitRedisModule,
        AuthKitMailModule,
        ThrottlerModule.forRootAsync({
          inject: [AUTH_KIT_OPTIONS, AUTH_KV_STORE],
          useFactory: (opts: ResolvedAuthKitOptions, kv: KeyValueStore) => ({
            throttlers: [{ ttl: opts.throttle.ttlMs, limit: opts.throttle.limit }],
            storage: new KvThrottlerStorage(kv),
          }),
        }),
        PassportModule.register({ defaultStrategy: 'auth-kit-jwt' }),
        JwtModule.register({}),
      ],
      controllers: [HealthController, AuthController],
      providers: [
        {
          provide: AUTH_KIT_OPTIONS,
          inject: options.inject ?? [],
          useFactory: async (...args: never[]): Promise<ResolvedAuthKitOptions> => {
            const raw = await options.useFactory(...args);
            const resolved = mergeWithDefaults(raw);
            validateAuthKitOptions(resolved);
            return resolved;
          },
        },
        ...CORE_PROVIDERS,
      ],
      exports: [
        AUTH_KIT_OPTIONS,
        AUTH_USER_ENTITY,
        AUTH_USER_REPOSITORY,
        AUTH_REGISTER_DTO,
        AUTH_VERIFICATION_STRATEGY,
        AUTH_PASSWORD_BREACH_CHECKER,
        AUTH_CAPTCHA_VERIFIER,
        AuthKitRedisModule,
        AuthKitMailModule,
        UsersService,
        AccountPurgeService,
        PasswordHasher,
        PasswordPolicyService,
        IdentifierNormalizer,
        LockoutService,
        DisposableEmailService,
        DeviceFingerprintService,
        I18nService,
        CaptchaService,
        TokenService,
        SessionsService,
        OtpService,
        JwtAuthGuard,
        CsrfGuard,
      ],
    };
  }
}
