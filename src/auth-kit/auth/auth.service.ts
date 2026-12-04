import { Inject, Injectable, Optional } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { createHash } from 'node:crypto';
import { DataSource, QueryFailedError } from 'typeorm';
import {
  AUTH_KIT_OPTIONS,
  AUTH_KV_STORE,
  AUTH_PASSWORD_BREACH_CHECKER,
  AUTH_VERIFICATION_STRATEGY,
} from '../auth-kit.constants';
import type { ResolvedAuthKitOptions } from '../auth-kit.options';
import { AuthErrorCode } from '../errors/auth-error-code.enum';
import { AuthException } from '../errors/auth.exception';
import { AUTH_EVENTS } from '../events/auth-events';
import { I18nService } from '../i18n/i18n.service';
import { MailQueueService } from '../mail/mail-queue.service';
import { OtpService } from '../otp/otp.service';
import type { KeyValueStore } from '../redis/key-value-store.interface';
import { DeviceFingerprintService } from '../security/device-fingerprint.service';
import { DisposableEmailService } from '../security/disposable-email.service';
import { IdentifierNormalizer } from '../security/identifier-normalizer.service';
import { LockoutService } from '../security/lockout.service';
import type { PasswordBreachChecker } from '../security/password-breach-checker.interface';
import { PasswordHasher } from '../security/password-hasher.service';
import { PasswordPolicyService } from '../security/password-policy.service';
import { type SessionMeta, SessionsService } from '../sessions/sessions.service';
import type { AuthSessionContext } from '../strategies/jwt.strategy';
import { TokenService } from '../tokens/token.service';
import type { BaseUser } from '../users/base-user.entity';
import { UsersService } from '../users/users.service';
import type { VerificationStrategy } from '../verification/verification-strategy.interface';
import type {
  LoginResponseDto,
  MessageResponseDto,
  RegisterResponseDto,
} from './dto/auth-responses.dto';
import type { ChangeEmailDto } from './dto/change-email.dto';
import type { ChangePasswordDto } from './dto/change-password.dto';
import type { ConfirmChangeEmailDto } from './dto/confirm-change-email.dto';
import type { DeleteAccountDto } from './dto/delete-account.dto';
import type { ForgotPasswordDto } from './dto/forgot-password.dto';
import type { LoginDto } from './dto/login.dto';
import type { BaseRegisterDto } from './dto/register.dto';
import type { ResendOtpDto } from './dto/resend-otp.dto';
import type { ResetPasswordDto } from './dto/reset-password.dto';
import type { VerifyAccountDto } from './dto/verify-account.dto';

const REGISTER_SUCCESS_MESSAGE =
  'If the account can be created, a verification message will be sent.';

const RESEND_OTP_SUCCESS_MESSAGE =
  'If the account exists and is unverified, a verification code has been sent.';

const FORGOT_PASSWORD_SUCCESS_MESSAGE =
  'If the account exists, a password reset code has been sent.';

const CHANGE_EMAIL_SUCCESS_MESSAGE =
  'If the email address is eligible, a verification code has been sent.';

@Injectable()
export class AuthService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly usersService: UsersService,
    private readonly passwordHasher: PasswordHasher,
    private readonly passwordPolicy: PasswordPolicyService,
    private readonly normalizer: IdentifierNormalizer,
    private readonly tokenService: TokenService,
    private readonly sessionsService: SessionsService,
    private readonly otpService: OtpService,
    private readonly mailQueue: MailQueueService,
    private readonly lockoutService: LockoutService,
    private readonly disposableEmail: DisposableEmailService,
    private readonly deviceFingerprint: DeviceFingerprintService,
    private readonly i18n: I18nService,
    @Inject(AUTH_PASSWORD_BREACH_CHECKER)
    private readonly breachChecker: PasswordBreachChecker,
    @Inject(AUTH_KV_STORE)
    private readonly kv: KeyValueStore,
    @Inject(AUTH_VERIFICATION_STRATEGY)
    private readonly verificationStrategy: VerificationStrategy,
    @Inject(AUTH_KIT_OPTIONS)
    private readonly options: ResolvedAuthKitOptions,
    @Optional()
    private readonly eventEmitter?: EventEmitter2,
  ) { }

  async register(dto: BaseRegisterDto, locale = 'en'): Promise<RegisterResponseDto> {
    this.passwordPolicy.validate(dto.password);
    await this.breachChecker.assertNotBreached(dto.password);

    const email = this.normalizer.normalizeEmail(dto.email);
    this.disposableEmail.assertAllowed(email);
    const username = dto.username ? this.normalizer.normalizeUsername(dto.username) : null;
    const phone = dto.phone ? this.normalizer.normalizePhone(dto.phone) : null;

    const passwordHash = await this.passwordHasher.hash(dto.password);
    let createdUser: BaseUser | null = null;

          try {
            createdUser = await this.dataSource.transaction<BaseUser | null>(async (manager) => {
              const existing = await this.usersService.findLatestByEmail(email, manager);
              if (existing) {
                if (existing.deletedAt === null) {
                  return null;
                }
                  const graceMs = this.options.accountDeletion.reRegisterGraceDays * 24 * 60 * 60 * 1000;
                  if (Date.now() - existing.deletedAt.getTime() < graceMs) {
                    return null;
                  }
                }

                if (username && (await this.usersService.existsActiveByUsername(username, manager))) {
                  return null;
                }
                if (phone && (await this.usersService.existsActiveByPhone(phone, manager))) {
                  return null;
                }

                const autoVerify = !this.options.features.emailVerification;
                const user = this.usersService.createEntity(
                  {
                    email,
                    username,
                    phone,
                    passwordHash,
                    isVerified: autoVerify,
                    verifiedAt: autoVerify ? new Date() : null,
                  },
                  manager,
                );

              if (this.options.hooks.onRegister) {
                await this.options.hooks.onRegister(user, dto, manager);
              }

              return this.usersService.save(user, manager);
            });
    } catch (err: unknown) {
      if (this.isUniqueViolation(err)) {
        return { message: REGISTER_SUCCESS_MESSAGE };
      }
      throw err;
    }

      if (createdUser) {
        this.eventEmitter?.emit(AUTH_EVENTS.USER_REGISTERED, {
          userId: createdUser.id,
          email: createdUser.email,
          createdAt: createdUser.createdAt,
        });

        if (this.options.features.emailVerification) {
          await this.verificationStrategy.sendVerification(createdUser, locale);
        }
      }

      return { message: REGISTER_SUCCESS_MESSAGE };
    }

      async verifyAccount(dto: VerifyAccountDto, locale = 'en'): Promise<MessageResponseDto> {
        const email = this.normalizer.normalizeEmail(dto.email);
        const user = await this.usersService.findByIdentifier(email, 'email');

        if (!user || user.deletedAt !== null) {
          throw new AuthException(AuthErrorCode.AUTH_OTP_INVALID, {
            message: 'Invalid verification code',
          });
        }

        await this.verificationStrategy.verify(user, dto.otp);

        if (!user.isVerified) {
          const verifiedAt = new Date();
          user.isVerified = true;
          user.verifiedAt = verifiedAt;
          await this.usersService.save(user);

          this.eventEmitter?.emit(AUTH_EVENTS.USER_VERIFIED, {
            userId: user.id,
            email: user.email,
            verifiedAt,
          });

          await this.mailQueue.enqueue({
            template: 'welcome',
            to: user.email,
            locale,
            context: {},
          });
        }

        return { message: 'Account verified successfully.' };
      }

  async resendOtp(dto: ResendOtpDto, locale = 'en'): Promise < MessageResponseDto > {
          const email = this.normalizer.normalizeEmail(dto.email);
          const emailHash = createHash('sha256').update(email).digest('hex');

          await this.otpService.checkAndRecordResend('verify-account', emailHash);

          const user = await this.usersService.findByIdentifier(email, 'email');
          if(user && user.deletedAt === null && !user.isVerified) {
          await this.verificationStrategy.sendVerification(user, locale);
        }

        return { message: RESEND_OTP_SUCCESS_MESSAGE };
      }

  async login(
          dto: LoginDto,
          meta: SessionMeta = {},
          locale = 'en',
        ): Promise < LoginResponseDto > {
          const ip = meta.ip ?? 'unknown';
          const userAgent = meta.userAgent ?? null;

    let normalizedIdentifier: string;
          try {
            normalizedIdentifier = this.normalizer.normalizeIdentifier(dto.identifier);
          } catch {
            await this.passwordHasher.verifyDummy(dto.password);
            throw new AuthException(AuthErrorCode.AUTH_INVALID_CREDENTIALS, {
              message: 'Invalid credentials',
            });
          }

    try {
      await this.lockoutService.assertNotLocked(normalizedIdentifier, ip);
        } catch (err: unknown) {
          await this.passwordHasher.verifyDummy(dto.password);
          throw err;
        }

        const user = await this.usersService.findByIdentifier(normalizedIdentifier);
        if (!user || user.deletedAt !== null) {
          await this.passwordHasher.verifyDummy(dto.password);
          await this.lockoutService.recordAttempt({
            identifier: normalizedIdentifier,
            ip,
            userId: null,
            userAgent,
            success: false,
          });
          throw new AuthException(AuthErrorCode.AUTH_INVALID_CREDENTIALS, {
            message: 'Invalid credentials',
          });
        }

        const valid = await this.passwordHasher.verify(user.passwordHash, dto.password);
        if (!valid) {
          await this.lockoutService.recordAttempt({
            identifier: normalizedIdentifier,
            ip,
            userId: user.id,
            userAgent,
            success: false,
          });
          throw new AuthException(AuthErrorCode.AUTH_INVALID_CREDENTIALS, {
            message: 'Invalid credentials',
          });
        }

        if (this.options.features.emailVerification && !user.isVerified) {
          throw new AuthException(AuthErrorCode.AUTH_ACCOUNT_NOT_VERIFIED, {
            message: 'Account email is not verified',
          });
        }

        await this.lockoutService.recordAttempt({
          identifier: normalizedIdentifier,
          ip,
          userId: user.id,
          userAgent,
          success: true,
        });

        const deviceInfo = this.deviceFingerprint.compute(userAgent, ip);
        const isNewDevice = await this.deviceFingerprint.isNewDevice(user.id, deviceInfo.fingerprint);

        const issued = await this.sessionsService.createSession(user, {
          ...meta,
          deviceFingerprint: deviceInfo.fingerprint,
        });

        const now = new Date();
        this.eventEmitter?.emit(AUTH_EVENTS.USER_LOGGED_IN, {
          userId: user.id,
          sessionId: issued.sessionId,
          familyId: issued.familyId,
          ip: meta.ip ?? null,
          userAgent,
          newDevice: isNewDevice,
          timestamp: now,
        });

        if (isNewDevice && this.options.features.newDeviceEmail) {
          this.eventEmitter?.emit(AUTH_EVENTS.USER_NEW_DEVICE_LOGIN, {
            userId: user.id,
            deviceName: deviceInfo.deviceName,
            timestamp: now,
          });

          await this.mailQueue.enqueue({
            template: 'new-device-login',
            to: user.email,
            locale,
            context: {
              time: this.i18n.formatDateTime(now, locale),
              deviceName: deviceInfo.deviceName,
              location: deviceInfo.approxLocation,
            },
          });
        }

        const profile = this.usersService.serialize(user);

        return {
          accessToken: issued.accessToken,
          refreshToken: issued.refreshToken,
          expiresIn: issued.expiresIn,
          tokenType: 'Bearer',
          user: profile,
        };
      }

  async refresh(rawRefreshToken: string, meta: SessionMeta = {}): Promise<LoginResponseDto> {
        const issued = await this.sessionsService.rotateRefreshToken(rawRefreshToken, meta);
        const profile = this.usersService.serialize(issued.user);

        return {
          accessToken: issued.accessToken,
          refreshToken: issued.refreshToken,
          expiresIn: issued.expiresIn,
          tokenType: 'Bearer',
          user: profile,
        };
      }

  async logout(user: BaseUser, authContext?: AuthSessionContext): Promise<void> {
        if (authContext) {
          try {
            await this.sessionsService.revokeSessionById(user.id, authContext.sessionId);
          } catch (err: unknown) {
            if (!(err instanceof AuthException && err.code === AuthErrorCode.AUTH_SESSION_NOT_FOUND)) {
              throw err;
            }
          }
          await this.tokenService.blacklistAccessToken(authContext.jti, authContext.exp);
        }
      }

  async logoutAll(user: BaseUser, authContext?: AuthSessionContext): Promise<void> {
        await this.sessionsService.revokeAllSessions(user.id, 'logout_all');
        user.tokenVersion += 1;
        await this.usersService.save(user);
        if (authContext) {
          await this.tokenService.blacklistAccessToken(authContext.jti, authContext.exp);
        }
      }

  async forgotPassword(dto: ForgotPasswordDto, locale = 'en'): Promise < MessageResponseDto > {
          const email = this.normalizer.normalizeEmail(dto.email);
          const emailHash = createHash('sha256').update(email).digest('hex');

          await this.otpService.checkAndRecordResend('reset-password', emailHash);

          const user = await this.usersService.findByIdentifier(email, 'email');
          if(user && user.deletedAt === null) {
          const otp = await this.otpService.issue('reset-password', user.id);
          const ttlMinutes = Math.max(1, Math.round(this.options.otp.ttlSeconds / 60));
          await this.mailQueue.enqueue({
            template: 'reset-password',
            to: user.email,
            locale,
            context: { otp, ttlMinutes },
          });
        }

        return { message: FORGOT_PASSWORD_SUCCESS_MESSAGE };
      }

  async resetPassword(dto: ResetPasswordDto, locale = 'en'): Promise < MessageResponseDto > {
          this.passwordPolicy.validate(dto.newPassword);
          await this.breachChecker.assertNotBreached(dto.newPassword);

          const email = this.normalizer.normalizeEmail(dto.email);
          const user = await this.usersService.findByIdentifier(email, 'email');

          if(!user || user.deletedAt !== null) {
          throw new AuthException(AuthErrorCode.AUTH_OTP_INVALID, {
            message: 'Invalid verification code',
          });
        }

        await this.otpService.verify('reset-password', user.id, dto.otp);

        const now = new Date();
        user.passwordHash = await this.passwordHasher.hash(dto.newPassword);
        user.passwordChangedAt = now;
        user.tokenVersion += 1;
        await this.usersService.save(user);

        await this.sessionsService.revokeAllSessions(user.id, 'password_reset');

        this.eventEmitter?.emit(AUTH_EVENTS.PASSWORD_RESET, {
          userId: user.id,
          timestamp: now,
        });

        await this.mailQueue.enqueue({
          template: 'password-changed',
          to: user.email,
          locale,
          context: {},
        });

        return { message: 'Password has been reset successfully.' };
      }

  async changePassword(
        user: BaseUser,
        dto: ChangePasswordDto,
        authContext?: AuthSessionContext,
        locale = 'en',
      ): Promise<MessageResponseDto> {
        const valid = await this.passwordHasher.verify(user.passwordHash, dto.currentPassword);
        if (!valid) {
          throw new AuthException(AuthErrorCode.AUTH_PASSWORD_INCORRECT, {
            message: 'Current password is incorrect',
          });
        }

        if (
          dto.newPassword === dto.currentPassword ||
          (await this.passwordHasher.verify(user.passwordHash, dto.newPassword))
        ) {
          throw new AuthException(AuthErrorCode.AUTH_PASSWORD_WEAK, {
            message: 'New password must differ from current password',
          });
        }

        this.passwordPolicy.validate(dto.newPassword);
        await this.breachChecker.assertNotBreached(dto.newPassword);

        const now = new Date();
        user.passwordHash = await this.passwordHasher.hash(dto.newPassword);
        user.passwordChangedAt = now;

        if (this.options.password.revokeAllOnPasswordChange) {
          user.tokenVersion += 1;
          await this.usersService.save(user);
          await this.sessionsService.revokeAllSessions(user.id, 'password_changed');
          if (authContext) {
            await this.tokenService.blacklistAccessToken(authContext.jti, authContext.exp);
          }
        } else {
          await this.usersService.save(user);
          await this.sessionsService.revokeOtherSessions(
            user.id,
            authContext?.sessionId,
            'password_changed',
          );
        }

        this.eventEmitter?.emit(AUTH_EVENTS.PASSWORD_CHANGED, {
          userId: user.id,
          timestamp: now,
        });

        await this.mailQueue.enqueue({
          template: 'password-changed',
          to: user.email,
          locale,
          context: {},
        });

        return { message: 'Password changed successfully.' };
      }

  async changeEmail(
        user: BaseUser,
        dto: ChangeEmailDto,
        locale = 'en',
      ): Promise < MessageResponseDto > {
        const valid = await this.passwordHasher.verify(user.passwordHash, dto.currentPassword);
        if(!valid) {
          throw new AuthException(AuthErrorCode.AUTH_PASSWORD_INCORRECT, {
            message: 'Current password is incorrect',
          });
        }

    const newEmail = this.normalizer.normalizeEmail(dto.newEmail);
        await this.otpService.checkAndRecordResend('change-email', user.id);

        if(newEmail === user.email || (await this.usersService.existsActiveByEmail(newEmail))) {
          return { message: CHANGE_EMAIL_SUCCESS_MESSAGE };
        }

        await this.kv.set(this.pendingEmailKey(user.id), newEmail, this.options.otp.ttlSeconds);
        const otp = await this.otpService.issue('change-email', user.id);
        const ttlMinutes = Math.max(1, Math.round(this.options.otp.ttlSeconds / 60));

        await this.mailQueue.enqueue({
          template: 'change-email',
          to: newEmail,
          locale,
          context: { otp, ttlMinutes },
        });

        return { message: CHANGE_EMAIL_SUCCESS_MESSAGE };
      }

  async confirmChangeEmail(
        user: BaseUser,
        dto: ConfirmChangeEmailDto,
        authContext?: AuthSessionContext,
        locale = 'en',
      ): Promise<MessageResponseDto> {
        await this.otpService.verify('change-email', user.id, dto.otp);

        const pendingKey = this.pendingEmailKey(user.id);
        const newEmail = await this.kv.get(pendingKey);
        if (!newEmail) {
          throw new AuthException(AuthErrorCode.AUTH_OTP_EXPIRED, {
            message: 'Email change request has expired',
          });
        }
        await this.kv.del(pendingKey);

        const oldEmail = user.email;

        await this.dataSource.transaction(async (manager) => {
          if (await this.usersService.existsActiveByEmail(newEmail, manager)) {
            throw new AuthException(AuthErrorCode.AUTH_EMAIL_TAKEN, {
              message: 'Email address is already in use',
            });
          }
          user.email = newEmail;
          user.isVerified = true;
          user.verifiedAt = new Date();
          await this.usersService.save(user, manager);
        });

        await this.sessionsService.revokeOtherSessions(
          user.id,
          authContext?.sessionId,
          'email_changed',
        );

        await this.mailQueue.enqueue({
          template: 'email-changed',
          to: oldEmail,
          locale,
          context: { newEmail },
        });

        return { message: 'Email address updated successfully.' };
      }

  async deleteAccount(
        user: BaseUser,
        dto: DeleteAccountDto,
        authContext?: AuthSessionContext,
        locale = 'en',
      ): Promise<void> {
        const valid = await this.passwordHasher.verify(user.passwordHash, dto.currentPassword);
        if (!valid) {
          throw new AuthException(AuthErrorCode.AUTH_PASSWORD_INCORRECT, {
            message: 'Current password is incorrect',
          });
        }

        const deletedAt = new Date();
        user.deletedAt = deletedAt;
        user.tokenVersion += 1;
        await this.usersService.save(user);

        await this.sessionsService.revokeAllSessions(user.id, 'account_deleted');
        if (authContext) {
          await this.tokenService.blacklistAccessToken(authContext.jti, authContext.exp);
        }
        await this.otpService.invalidateAll(user.id);
        await this.kv.del(this.pendingEmailKey(user.id));

        await this.mailQueue.enqueue({
          template: 'account-deleted',
          to: user.email,
          locale,
          context: {},
        });

        this.eventEmitter?.emit(AUTH_EVENTS.USER_DELETED, {
          userId: user.id,
          deletedAt,
        });
      }

  private pendingEmailKey(userId: string): string {
        return `pending-email:${userId}`;
      }

  private isUniqueViolation(err: unknown): boolean {
        if (err instanceof QueryFailedError) {
          const driverErr = err.driverError as { code?: string } | undefined;
          return driverErr?.code === '23505';
        }
        return false;
      }
    }
