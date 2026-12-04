import { JwtService } from '@nestjs/jwt';
import type { DataSource, EntityManager } from 'typeorm';
import { mergeWithDefaults } from '../auth-kit.options';
import { AuthErrorCode } from '../errors/auth-error-code.enum';
import { I18nService } from '../i18n/i18n.service';
import type { MailQueueService } from '../mail/mail-queue.service';
import type { OtpService } from '../otp/otp.service';
import { MemoryKvStore } from '../redis/memory-kv.store';
import type { DeviceFingerprintService } from '../security/device-fingerprint.service';
import { DisposableEmailService } from '../security/disposable-email.service';
import { IdentifierNormalizer } from '../security/identifier-normalizer.service';
import type { LockoutService } from '../security/lockout.service';
import type { PasswordBreachChecker } from '../security/password-breach-checker.interface';
import { PasswordHasher } from '../security/password-hasher.service';
import { PasswordPolicyService } from '../security/password-policy.service';
import type { SessionsService } from '../sessions/sessions.service';
import { TokenService } from '../tokens/token.service';
import type { BaseUser } from '../users/base-user.entity';
import type { UsersService } from '../users/users.service';
import type { VerificationStrategy } from '../verification/verification-strategy.interface';
import { AuthService } from './auth.service';

describe('AuthService', () => {
  const makeService = (overrides?: {
    emailVerification?: boolean;
    existingUser?: BaseUser | null;
    onRegister?: jest.Mock;
  }) => {
    const options = mergeWithDefaults({
      jwt: {
        issuer: 'auth-kit',
        audience: 'app',
        accessSecret: 'a'.repeat(32),
        refreshSecret: 'b'.repeat(32),
      },
      otp: { pepper: 'c'.repeat(16) },
      password: {
        hash: { memoryCost: 4096, timeCost: 2, parallelism: 1 },
      },
      features: {
        emailVerification: overrides?.emailVerification ?? false,
      },
      hooks: {
        onRegister: overrides?.onRegister,
      },
    });

    const savedUsers: BaseUser[] = [];
    const usersService = {
      findLatestByEmail: jest.fn().mockResolvedValue(overrides?.existingUser ?? null),
      existsActiveByUsername: jest.fn().mockResolvedValue(false),
      existsActiveByPhone: jest.fn().mockResolvedValue(false),
      findByIdentifier: jest.fn().mockResolvedValue(overrides?.existingUser ?? null),
      createEntity: jest.fn((data: Partial<BaseUser>) => ({
        id: 'user-1',
        tokenVersion: 0,
        createdAt: new Date(),
        updatedAt: new Date(),
        deletedAt: null,
        ...data,
      })),
      save: jest.fn((user: BaseUser) => {
        savedUsers.push(user);
        return Promise.resolve(user);
      }),
      serialize: jest.fn((user: BaseUser) => ({
        id: user.id,
        email: user.email,
        username: user.username,
        phone: user.phone,
        isVerified: user.isVerified,
        verifiedAt: user.verifiedAt,
        createdAt: user.createdAt,
        updatedAt: user.updatedAt,
      })),
    } as unknown as UsersService;

    const dataSource = {
      transaction: jest.fn((cb: (manager: EntityManager) => Promise<void>) =>
        cb({} as EntityManager),
      ),
    } as unknown as DataSource;

    const otpService = {
      checkAndRecordResend: jest.fn(),
      issue: jest.fn().mockResolvedValue('123456'),
      verify: jest.fn(),
    } as unknown as OtpService;

    const mailQueue = {
      enqueue: jest.fn().mockResolvedValue(undefined),
    } as unknown as MailQueueService;

    const verificationStrategy = {
      sendVerification: jest.fn().mockResolvedValue(undefined),
      verify: jest.fn().mockResolvedValue(undefined),
    } as unknown as VerificationStrategy;

    const kv = new MemoryKvStore('test:');
    const tokenService = new TokenService(new JwtService(), options, kv);

    const sessionsService = {
      createSession: jest.fn((user: BaseUser) =>
        Promise.resolve({
          accessToken: 'at-1',
          refreshToken: 'rt-1',
          expiresIn: '15m',
          sessionId: 's-1',
          familyId: 'f-1',
          user,
        }),
      ),
      rotateRefreshToken: jest.fn(),
      revokeSessionById: jest.fn(),
      revokeAllSessions: jest.fn(),
    } as unknown as SessionsService;

    const lockoutService = {
      assertNotLocked: jest.fn().mockResolvedValue(undefined),
      requiresAdaptiveCaptcha: jest.fn().mockResolvedValue(false),
      recordAttempt: jest.fn().mockResolvedValue(undefined),
    } as unknown as LockoutService;

    const breachChecker: PasswordBreachChecker = {
      assertNotBreached: jest.fn().mockResolvedValue(undefined),
    };

    const deviceFingerprint = {
      compute: jest.fn().mockReturnValue({
        fingerprint: 'fp-1',
        deviceName: 'Chrome 130 on Windows',
        approxLocation: '127.0.0.0/24',
      }),
      isNewDevice: jest.fn().mockResolvedValue(false),
    } as unknown as DeviceFingerprintService;

    const hasher = new PasswordHasher(options);
    const service = new AuthService(
      dataSource,
      usersService,
      hasher,
      new PasswordPolicyService(options),
      new IdentifierNormalizer(options),
      tokenService,
      sessionsService,
      otpService,
      mailQueue,
      lockoutService,
      new DisposableEmailService(options),
      deviceFingerprint,
      new I18nService(options),
      breachChecker,
      kv,
      verificationStrategy,
      options,
    );

    return { service, usersService, hasher, savedUsers };
  };

  it('registers a new user and calls onRegister hook', async () => {
    const onRegister = jest.fn();
    const { service, savedUsers } = makeService({ onRegister });

    const res = await service.register({
      email: 'Test@Example.com',
      password: 'StrongP@ssw0rd!',
    });

    expect(res.message).toContain('verification');
    expect(onRegister).toHaveBeenCalledTimes(1);
    expect(savedUsers[0]?.email).toBe('test@example.com');
  });

  it('returns uniform 202 response when active email already exists (anti-enumeration)', async () => {
    const existing = { id: '1', email: 'test@example.com', deletedAt: null } as BaseUser;
    const { service, savedUsers } = makeService({ existingUser: existing });

    const res = await service.register({
      email: 'test@example.com',
      password: 'StrongP@ssw0rd!',
    });

    expect(res.message).toContain('verification');
    expect(savedUsers).toHaveLength(0);
  });

  it('allows re-registration if soft-deleted past grace period', async () => {
    const oldDeletedAt = new Date(Date.now() - 31 * 24 * 60 * 60 * 1000);
    const existing = { id: '1', email: 'test@example.com', deletedAt: oldDeletedAt } as BaseUser;
    const { service, savedUsers } = makeService({ existingUser: existing });

    await service.register({
      email: 'test@example.com',
      password: 'StrongP@ssw0rd!',
    });

    expect(savedUsers).toHaveLength(1);
  });

  it('rejects soft-deleted user on login with AUTH_INVALID_CREDENTIALS', async () => {
    const existing = {
      id: '1',
      email: 'test@example.com',
      passwordHash: '$argon2id$v=19$m=4096,t=2,p=1$salt$hash',
      deletedAt: new Date(),
    } as BaseUser;
    const { service } = makeService({ existingUser: existing });

    await expect(
      service.login({ identifier: 'test@example.com', password: 'StrongP@ssw0rd!' }),
    ).rejects.toMatchObject({ code: AuthErrorCode.AUTH_INVALID_CREDENTIALS });
  });

  it('rejects unverified user when emailVerification is enabled', async () => {
    const { service, hasher, usersService } = makeService({ emailVerification: true });
    const passwordHash = await hasher.hash('StrongP@ssw0rd!');
    (usersService.findByIdentifier as jest.Mock).mockResolvedValue({
      id: '1',
      email: 'test@example.com',
      passwordHash,
      isVerified: false,
      deletedAt: null,
      tokenVersion: 0,
    });

    await expect(
      service.login({ identifier: 'test@example.com', password: 'StrongP@ssw0rd!' }),
    ).rejects.toMatchObject({ code: AuthErrorCode.AUTH_ACCOUNT_NOT_VERIFIED });
  });
});
