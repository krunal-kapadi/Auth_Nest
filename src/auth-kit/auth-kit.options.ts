import type { InjectionToken, ModuleMetadata, OptionalFactoryDependency, Type } from '@nestjs/common';
import type Redis from 'ioredis';
import type { CountryCode } from 'libphonenumber-js';
import type { EntityManager } from 'typeorm';
import type { BaseRegisterDto } from './auth/dto/register.dto';
import type { MailProvider } from './mail/mail-provider.interface';
import type { TemplateRenderer } from './mail/template-renderer.interface';
import type { CaptchaVerifier } from './security/captcha-verifier.interface';
import { DEFAULT_DISPOSABLE_DOMAINS } from './security/disposable-email.service';
import type { PasswordBreachChecker } from './security/password-breach-checker.interface';
import type { BaseUser } from './users/base-user.entity';

export type LoginIdentifier = 'email' | 'username' | 'phone';
export type TokenDeliveryMode = 'body' | 'cookie';
export type JwtAlgorithm = 'HS256' | 'RS256';
export type RedisFallbackMode = 'memory' | 'none';

export interface FeatureFlags {
  emailVerification: boolean;
  cookieMode: boolean;
  lockout: boolean;
  breachedPasswordCheck: boolean;
  captcha: boolean;
  accessBlacklist: boolean;
  disposableEmailBlock: boolean;
  newDeviceEmail: boolean;
}

export interface PasswordOptions {
  minLength?: number;
  maxLength?: number;
  requireUppercase?: boolean;
  requireLowercase?: boolean;
  requireDigit?: boolean;
  requireSpecial?: boolean;
  revokeAllOnPasswordChange?: boolean;
  hash?: {
    memoryCost?: number;
    timeCost?: number;
    parallelism?: number;
  };
}

export interface UsernameOptions {
  minLength?: number;
  maxLength?: number;
  reservedNames?: string[];
}

export type MailWorkerMode = 'inline' | 'standalone' | 'off';

export interface MailSmtpOptions {
  host: string;
  port: number;
  secure?: boolean;
  user?: string;
  pass?: string;
}

export interface MailOptions {
  provider?: Type<MailProvider> | MailProvider;
  templateRenderer?: Type<TemplateRenderer> | TemplateRenderer;
  from?: string;
  appName?: string;
  templatesPath?: string;
  queueName?: string;
  worker?: MailWorkerMode;
  attempts?: number;
  backoffMs?: number;
  removeOnComplete?: { age?: number; count?: number };
  removeOnFail?: { age?: number; count?: number };
  smtp?: MailSmtpOptions;
}

export interface PhoneOptions {
  defaultCountry?: CountryCode;
}

export interface AuthKitHooks<
  TUser extends BaseUser = BaseUser,
  TRegisterDto extends BaseRegisterDto = BaseRegisterDto,
> {
  onRegister?: (user: TUser, dto: TRegisterDto, manager: EntityManager) => Promise<void> | void;
  serializeUser?: (user: TUser) => Record<string, unknown>;
}

export interface AuthKitOptions {
  nodeEnv?: 'development' | 'test' | 'production';
  tablePrefix?: string;
  userEntity?: Type<BaseUser>;
  registerDto?: Type<BaseRegisterDto>;
  loginIdentifier?: LoginIdentifier;
  jwt: {
    alg?: JwtAlgorithm;
    accessSecret?: string;
    refreshSecret?: string;
    accessTtl?: string;
    refreshTtl?: string;
    issuer: string;
    audience: string;
  };
  delivery?: {
    mode?: TokenDeliveryMode;
    cookie?: {
      domain?: string;
      secure?: boolean;
      sameSite?: 'lax' | 'strict' | 'none';
      accessName?: string;
      refreshName?: string;
      accessPath?: string;
      refreshPath?: string;
      csrfName?: string;
      csrfHeaderName?: string;
    };
  };
  tokens?: {
    refreshGraceSeconds?: number;
    cleanupCron?: string;
    cleanupRetentionDays?: number;
  };
  sessions?: {
    maxActivePerUser?: number;
  };
  password?: PasswordOptions;
  username?: UsernameOptions;
  phone?: PhoneOptions;
  accountDeletion?: {
    reRegisterGraceDays?: number;
  };
  otp?: {
    length?: number;
    ttlSeconds?: number;
    maxAttempts?: number;
    resendCooldownSeconds?: number;
    resendMaxCount?: number;
    resendWindowSeconds?: number;
    pepper: string;
  };
  mail?: MailOptions;
  lockout?: {
    maxAttempts?: number;
    windowSeconds?: number;
    lockSeconds?: number;
    identifierBackstopMaxAttempts?: number;
    identifierBackstopWindowSeconds?: number;
    ipMaxAttempts?: number;
    ipWindowSeconds?: number;
    ipLockSeconds?: number;
    attemptsRetentionDays?: number;
  };
  hibp?: {
    checker?: Type<PasswordBreachChecker> | PasswordBreachChecker;
    failMode?: 'open' | 'closed';
    minBreachCount?: number;
    timeoutMs?: number;
  };
  captcha?: {
    provider?: 'turnstile' | 'hcaptcha' | Type<CaptchaVerifier> | CaptchaVerifier;
    secretKey?: string;
    routes?: string[];
    failMode?: 'open' | 'closed';
    headerName?: string;
    bypassHeader?: string;
    bypassToken?: string;
    timeoutMs?: number;
  };
  security?: {
    disposableDomains?: string[];
  };
  throttle?: {
    ttlMs?: number;
    limit?: number;
  };
  deviceFingerprint?: {
    secret?: string;
    lookbackDays?: number;
    mode?: 'subnet' | 'exact';
  };
  i18n?: {
    defaultLocale?: string;
    localesPath?: string;
  };
  redis?: {
    url?: string;
    client?: Redis;
    fallback?: RedisFallbackMode;
    keyPrefix?: string;
  };
  features?: Partial<FeatureFlags>;
  hooks?: AuthKitHooks;
  swagger?: {
    enabled?: boolean;
  };
  logging?: {
    level?: string;
  };
}

export interface ResolvedAuthKitOptions {
  nodeEnv: 'development' | 'test' | 'production';
  tablePrefix: string;
  userEntity?: Type<BaseUser>;
  registerDto?: Type<BaseRegisterDto>;
  loginIdentifier: LoginIdentifier;
  jwt: {
    alg: JwtAlgorithm;
    accessSecret?: string;
    refreshSecret?: string;
    accessTtl: string;
    refreshTtl: string;
    issuer: string;
    audience: string;
  };
  delivery: {
    mode: TokenDeliveryMode;
    cookie: {
      domain?: string;
      secure: boolean;
      sameSite: 'lax' | 'strict' | 'none';
      accessName: string;
      refreshName: string;
      accessPath: string;
      refreshPath: string;
      csrfName: string;
      csrfHeaderName: string;
    };
  };
  tokens: {
    refreshGraceSeconds: number;
    cleanupCron: string;
    cleanupRetentionDays: number;
  };
  sessions: {
    maxActivePerUser: number;
  };
  password: {
    minLength: number;
    maxLength: number;
    requireUppercase: boolean;
    requireLowercase: boolean;
    requireDigit: boolean;
    requireSpecial: boolean;
    revokeAllOnPasswordChange: boolean;
    hash: {
      memoryCost: number;
      timeCost: number;
      parallelism: number;
    };
  };
  username: {
    minLength: number;
    maxLength: number;
    reservedNames: string[];
  };
  phone: {
    defaultCountry: CountryCode;
  };
  accountDeletion: {
    reRegisterGraceDays: number;
  };
  otp: {
    length: number;
    ttlSeconds: number;
    maxAttempts: number;
    resendCooldownSeconds: number;
    resendMaxCount: number;
    resendWindowSeconds: number;
    pepper: string;
  };
  mail: {
    provider?: Type<MailProvider> | MailProvider;
    templateRenderer?: Type<TemplateRenderer> | TemplateRenderer;
    from: string;
    appName: string;
    templatesPath?: string;
    queueName: string;
    worker: MailWorkerMode;
    attempts: number;
    backoffMs: number;
    removeOnComplete: { age: number; count?: number };
    removeOnFail: { age: number; count?: number };
    smtp?: MailSmtpOptions;
  };
  lockout: {
    maxAttempts: number;
    windowSeconds: number;
    lockSeconds: number;
    identifierBackstopMaxAttempts: number;
    identifierBackstopWindowSeconds: number;
    ipMaxAttempts: number;
    ipWindowSeconds: number;
    ipLockSeconds: number;
    attemptsRetentionDays: number;
  };
  hibp: {
    checker?: Type<PasswordBreachChecker> | PasswordBreachChecker;
    failMode: 'open' | 'closed';
    minBreachCount: number;
    timeoutMs: number;
  };
  captcha: {
    provider?: 'turnstile' | 'hcaptcha' | Type<CaptchaVerifier> | CaptchaVerifier;
    secretKey?: string;
    routes: string[];
    failMode: 'open' | 'closed';
    headerName: string;
    bypassHeader?: string;
    bypassToken?: string;
    timeoutMs: number;
  };
  security: {
    disposableDomains: string[];
  };
  throttle: {
    ttlMs: number;
    limit: number;
  };
  deviceFingerprint: {
    secret?: string;
    lookbackDays: number;
    mode: 'subnet' | 'exact';
  };
  i18n: {
    defaultLocale: string;
    localesPath?: string;
  };
  redis: {
    url?: string;
    client?: Redis;
    fallback: RedisFallbackMode;
    keyPrefix: string;
  };
  features: FeatureFlags;
  hooks: AuthKitHooks;
  swagger: {
    enabled: boolean;
  };
  logging: {
    level: string;
  };
}

export interface AuthKitModuleAsyncOptions extends Pick<ModuleMetadata, 'imports'> {
  useFactory: (...args: never[]) => Promise<AuthKitOptions> | AuthKitOptions;
  inject?: (InjectionToken | OptionalFactoryDependency)[];
}

export const DEFAULT_FEATURES: FeatureFlags = {
  emailVerification: true,
  cookieMode: false,
  lockout: true,
  breachedPasswordCheck: false,
  captcha: false,
  accessBlacklist: false,
  disposableEmailBlock: false,
  newDeviceEmail: false,
};

export const DEFAULT_RESERVED_USERNAMES: string[] = [
  'admin',
  'administrator',
  'root',
  'system',
  'support',
  'help',
  'auth',
  'api',
  'null',
  'undefined',
  'me',
];

export function mergeWithDefaults(options: AuthKitOptions): ResolvedAuthKitOptions {
  const nodeEnv = options.nodeEnv ?? 'development';
  return {
    nodeEnv,
    tablePrefix: options.tablePrefix ?? 'auth_',
    userEntity: options.userEntity,
    registerDto: options.registerDto,
    loginIdentifier: options.loginIdentifier ?? 'email',
    jwt: {
      alg: options.jwt.alg ?? 'HS256',
      accessSecret: options.jwt.accessSecret,
      refreshSecret: options.jwt.refreshSecret,
      accessTtl: options.jwt.accessTtl ?? '15m',
      refreshTtl: options.jwt.refreshTtl ?? '7d',
      issuer: options.jwt.issuer,
      audience: options.jwt.audience,
    },
    delivery: {
      mode: options.delivery?.mode ?? 'body',
      cookie: {
        domain: options.delivery?.cookie?.domain,
        secure: options.delivery?.cookie?.secure ?? nodeEnv === 'production',
        sameSite: options.delivery?.cookie?.sameSite ?? 'lax',
        accessName: options.delivery?.cookie?.accessName ?? 'ak_at',
        refreshName: options.delivery?.cookie?.refreshName ?? 'ak_rt',
        accessPath: options.delivery?.cookie?.accessPath ?? '/',
        refreshPath: options.delivery?.cookie?.refreshPath ?? '/v1/auth',
        csrfName: options.delivery?.cookie?.csrfName ?? 'ak_csrf',
        csrfHeaderName: (options.delivery?.cookie?.csrfHeaderName ?? 'x-csrf-token').toLowerCase(),
      },
    },
    tokens: {
      refreshGraceSeconds: options.tokens?.refreshGraceSeconds ?? 10,
      cleanupCron: options.tokens?.cleanupCron ?? '0 3 * * *',
      cleanupRetentionDays: options.tokens?.cleanupRetentionDays ?? 7,
    },
    sessions: {
      maxActivePerUser: options.sessions?.maxActivePerUser ?? 10,
    },
    password: {
      minLength: options.password?.minLength ?? 10,
      maxLength: options.password?.maxLength ?? 128,
      requireUppercase: options.password?.requireUppercase ?? true,
      requireLowercase: options.password?.requireLowercase ?? true,
      requireDigit: options.password?.requireDigit ?? true,
      requireSpecial: options.password?.requireSpecial ?? true,
      revokeAllOnPasswordChange: options.password?.revokeAllOnPasswordChange ?? false,
      hash: {
        memoryCost: options.password?.hash?.memoryCost ?? 65536,
        timeCost: options.password?.hash?.timeCost ?? 3,
        parallelism: options.password?.hash?.parallelism ?? 1,
      },
    },
    username: {
      minLength: options.username?.minLength ?? 3,
      maxLength: options.username?.maxLength ?? 30,
      reservedNames: options.username?.reservedNames ?? DEFAULT_RESERVED_USERNAMES,
    },
    phone: {
      defaultCountry: options.phone?.defaultCountry ?? 'IN',
    },
    accountDeletion: {
      reRegisterGraceDays: options.accountDeletion?.reRegisterGraceDays ?? 30,
    },
    otp: {
      length: options.otp?.length ?? 6,
      ttlSeconds: options.otp?.ttlSeconds ?? 600,
      maxAttempts: options.otp?.maxAttempts ?? 5,
      resendCooldownSeconds: options.otp?.resendCooldownSeconds ?? 60,
      resendMaxCount: options.otp?.resendMaxCount ?? 3,
      resendWindowSeconds: options.otp?.resendWindowSeconds ?? 900,
      pepper: options.otp?.pepper ?? '',
    },
    mail: {
      provider: options.mail?.provider,
      templateRenderer: options.mail?.templateRenderer,
      from: options.mail?.from ?? 'no-reply@example.com',
      appName: options.mail?.appName ?? 'AuthKit',
      templatesPath: options.mail?.templatesPath,
      queueName: options.mail?.queueName ?? 'mail',
      worker: options.mail?.worker ?? 'inline',
      attempts: options.mail?.attempts ?? 5,
      backoffMs: options.mail?.backoffMs ?? 2000,
      removeOnComplete: {
        age: options.mail?.removeOnComplete?.age ?? 3600,
        count: options.mail?.removeOnComplete?.count ?? 1000,
      },
      removeOnFail: {
        age: options.mail?.removeOnFail?.age ?? 7 * 24 * 3600,
        count: options.mail?.removeOnFail?.count,
      },
      smtp: options.mail?.smtp,
    },
    lockout: {
      maxAttempts: options.lockout?.maxAttempts ?? 5,
      windowSeconds: options.lockout?.windowSeconds ?? 900,
      lockSeconds: options.lockout?.lockSeconds ?? 900,
      identifierBackstopMaxAttempts: options.lockout?.identifierBackstopMaxAttempts ?? 20,
      identifierBackstopWindowSeconds: options.lockout?.identifierBackstopWindowSeconds ?? 3600,
      ipMaxAttempts: options.lockout?.ipMaxAttempts ?? 30,
      ipWindowSeconds: options.lockout?.ipWindowSeconds ?? 900,
      ipLockSeconds: options.lockout?.ipLockSeconds ?? 900,
      attemptsRetentionDays: options.lockout?.attemptsRetentionDays ?? 90,
    },
    hibp: {
      checker: options.hibp?.checker,
      failMode: options.hibp?.failMode ?? 'open',
      minBreachCount: options.hibp?.minBreachCount ?? 1,
      timeoutMs: options.hibp?.timeoutMs ?? 2000,
    },
    captcha: {
      provider: options.captcha?.provider,
      secretKey: options.captcha?.secretKey,
      routes: options.captcha?.routes ?? ['register', 'forgot-password', 'resend-otp'],
      failMode: options.captcha?.failMode ?? 'closed',
      headerName: (options.captcha?.headerName ?? 'x-captcha-token').toLowerCase(),
      bypassHeader: options.captcha?.bypassHeader,
      bypassToken: options.captcha?.bypassToken,
      timeoutMs: options.captcha?.timeoutMs ?? 3000,
    },
    security: {
      disposableDomains: options.security?.disposableDomains ?? DEFAULT_DISPOSABLE_DOMAINS,
    },
    throttle: {
      ttlMs: options.throttle?.ttlMs ?? 60_000,
      limit: options.throttle?.limit ?? 60,
    },
    deviceFingerprint: {
      secret: options.deviceFingerprint?.secret,
      lookbackDays: options.deviceFingerprint?.lookbackDays ?? 90,
      mode: options.deviceFingerprint?.mode ?? 'subnet',
    },
    i18n: {
      defaultLocale: options.i18n?.defaultLocale ?? 'en',
      localesPath: options.i18n?.localesPath,
    },
    redis: {
      url: options.redis?.url,
      client: options.redis?.client,
      fallback: options.redis?.fallback ?? 'none',
      keyPrefix: options.redis?.keyPrefix ?? 'ak:',
    },
    features: {
      ...DEFAULT_FEATURES,
      ...options.features,
    },
    hooks: options.hooks ?? {},
    swagger: {
      enabled: options.swagger?.enabled ?? nodeEnv !== 'production',
    },
    logging: {
      level: options.logging?.level ?? 'info',
    },
  };
}
