import { Inject, Injectable } from '@nestjs/common';
import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import { AUTH_KIT_OPTIONS, AUTH_KV_STORE } from '../auth-kit.constants';
import type { ResolvedAuthKitOptions } from '../auth-kit.options';
import { AuthErrorCode } from '../errors/auth-error-code.enum';
import { AuthException } from '../errors/auth.exception';
import type { KeyValueStore } from '../redis/key-value-store.interface';

export type OtpPurpose = 'verify-account' | 'reset-password' | 'change-email';

@Injectable()
export class OtpService {
  constructor(
    @Inject(AUTH_KV_STORE)
    private readonly kv: KeyValueStore,
    @Inject(AUTH_KIT_OPTIONS)
    private readonly options: ResolvedAuthKitOptions,
  ) { }

  async checkAndRecordResend(purpose: OtpPurpose, identifierKey: string): Promise<void> {
    const cooldownKey = this.cooldownKey(purpose, identifierKey);
    const onCooldown = await this.kv.get(cooldownKey);
    if (onCooldown !== null) {
      throw new AuthException(AuthErrorCode.AUTH_OTP_COOLDOWN, {
        message: 'Please wait before requesting another verification code',
      });
    }

    const windowKey = this.resendWindowKey(purpose, identifierKey);
    const count = await this.kv.incr(windowKey, this.options.otp.resendWindowSeconds);
    if (count > this.options.otp.resendMaxCount) {
      throw new AuthException(AuthErrorCode.AUTH_RATE_LIMITED, {
        message: 'Too many verification code requests. Please try again later',
      });
    }

    await this.kv.set(cooldownKey, '1', this.options.otp.resendCooldownSeconds);
  }

  async issue(purpose: OtpPurpose, subjectKey: string): Promise<string> {
    const code = this.generateNumericOtp(this.options.otp.length);
    const hash = this.hashOtp(purpose, subjectKey, code);

    await this.kv.hset(
      this.otpKey(purpose, subjectKey),
      {
        hash,
        attempts: '0',
        createdAt: String(Date.now()),
      },
      this.options.otp.ttlSeconds,
    );

    return code;
  }

  async verify(purpose: OtpPurpose, subjectKey: string, code: string): Promise<void> {
    const key = this.otpKey(purpose, subjectKey);
    const data = await this.kv.hgetall(key);
    const storedHash = data['hash'];

    if (!storedHash) {
      throw new AuthException(AuthErrorCode.AUTH_OTP_EXPIRED, {
        message: 'Verification code is invalid or has expired',
      });
    }

    const expectedHash = this.hashOtp(purpose, subjectKey, code.trim());
    const matches = this.constantTimeHexEqual(storedHash, expectedHash);

    if (!matches) {
      const currentAttempts = Number.parseInt(data['attempts'] ?? '0', 10);
      const nextAttempts = (Number.isNaN(currentAttempts) ? 0 : currentAttempts) + 1;

      if (nextAttempts >= this.options.otp.maxAttempts) {
        await this.kv.del(key);
        throw new AuthException(AuthErrorCode.AUTH_OTP_MAX_ATTEMPTS, {
          message: 'Maximum verification attempts exceeded. Please request a new code',
        });
      }

      await this.kv.hset(key, { attempts: String(nextAttempts) });
      throw new AuthException(AuthErrorCode.AUTH_OTP_INVALID, {
        message: 'Invalid verification code',
      });
    }

    await this.kv.del(key);
  }

  async invalidateAll(subjectKey: string): Promise<void> {
    const purposes: OtpPurpose[] = ['verify-account', 'reset-password', 'change-email'];
    await Promise.all(purposes.map((p) => this.kv.del(this.otpKey(p, subjectKey))));
  }

  private generateNumericOtp(length: number): string {
    const max = 10 ** length;
    const value = randomInt(0, max);
    return String(value).padStart(length, '0');
  }

  private hashOtp(purpose: OtpPurpose, subjectKey: string, code: string): string {
    return createHmac('sha256', this.options.otp.pepper)
      .update(`${purpose}:${subjectKey}:${code}`)
      .digest('hex');
  }

  private constantTimeHexEqual(a: string, b: string): boolean {
    if (a.length !== b.length) {
      return false;
    }
    const bufA = Buffer.from(a, 'hex');
    const bufB = Buffer.from(b, 'hex');
    if (bufA.length !== bufB.length) {
      return false;
    }
    return timingSafeEqual(bufA, bufB);
  }

  private otpKey(purpose: OtpPurpose, subjectKey: string): string {
    return `otp:${purpose}:${subjectKey}`;
  }

  private cooldownKey(purpose: OtpPurpose, identifierKey: string): string {
    return `otp:cooldown:${purpose}:${identifierKey}`;
  }

  private resendWindowKey(purpose: OtpPurpose, identifierKey: string): string {
    return `otp:resend:${purpose}:${identifierKey}`;
  }
}
