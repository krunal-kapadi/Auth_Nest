import { mergeWithDefaults } from '../auth-kit.options';
import { AuthErrorCode } from '../errors/auth-error-code.enum';
import { MemoryKvStore } from '../redis/memory-kv.store';
import { OtpService } from './otp.service';

describe('OtpService', () => {
  const options = mergeWithDefaults({
    jwt: {
      issuer: 'auth-kit',
      audience: 'app',
      accessSecret: 'a'.repeat(32),
      refreshSecret: 'b'.repeat(32),
    },
    otp: {
      length: 6,
      ttlSeconds: 600,
      maxAttempts: 5,
      resendCooldownSeconds: 60,
      resendMaxCount: 3,
      resendWindowSeconds: 900,
      pepper: 'c'.repeat(16),
    },
  });

  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-12-04T00:00:00.000Z'));
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('issues 6-digit OTP and enforces single-use', async () => {
    const kv = new MemoryKvStore('test:');
    const otpService = new OtpService(kv, options);

    const code = await otpService.issue('verify-account', 'user-1');
    expect(code).toMatch(/^\d{6}$/);

    await expect(otpService.verify('verify-account', 'user-1', code)).resolves.toBeUndefined();
    await expect(otpService.verify('verify-account', 'user-1', code)).rejects.toMatchObject({
      code: AuthErrorCode.AUTH_OTP_EXPIRED,
    });
  });

  it('replaces previous OTP when a new one is issued', async () => {
    const kv = new MemoryKvStore('test:');
    const otpService = new OtpService(kv, options);

    const first = await otpService.issue('verify-account', 'user-1');
    const second = await otpService.issue('verify-account', 'user-1');

    if (first !== second) {
      await expect(otpService.verify('verify-account', 'user-1', first)).rejects.toMatchObject({
        code: AuthErrorCode.AUTH_OTP_INVALID,
      });
    }
    await expect(otpService.verify('verify-account', 'user-1', second)).resolves.toBeUndefined();
  });

  it('invalidates OTP after max attempts (5)', async () => {
    const kv = new MemoryKvStore('test:');
    const otpService = new OtpService(kv, options);

    const code = await otpService.issue('verify-account', 'user-1');
    const wrong = code === '000000' ? '111111' : '000000';

    for (let i = 0; i < 4; i += 1) {
      await expect(otpService.verify('verify-account', 'user-1', wrong)).rejects.toMatchObject({
        code: AuthErrorCode.AUTH_OTP_INVALID,
      });
    }

    await expect(otpService.verify('verify-account', 'user-1', wrong)).rejects.toMatchObject({
      code: AuthErrorCode.AUTH_OTP_MAX_ATTEMPTS,
    });

    await expect(otpService.verify('verify-account', 'user-1', code)).rejects.toMatchObject({
      code: AuthErrorCode.AUTH_OTP_EXPIRED,
    });
  });

  it('expires OTP after TTL', async () => {
    const kv = new MemoryKvStore('test:');
    const otpService = new OtpService(kv, options);

    const code = await otpService.issue('verify-account', 'user-1');
    jest.advanceTimersByTime(600_000);

    await expect(otpService.verify('verify-account', 'user-1', code)).rejects.toMatchObject({
      code: AuthErrorCode.AUTH_OTP_EXPIRED,
    });
  });

  it('enforces 60s resend cooldown and max 3 resends per 15m', async () => {
    const kv = new MemoryKvStore('test:');
    const otpService = new OtpService(kv, options);

    await otpService.checkAndRecordResend('verify-account', 'email-hash-1');
    await expect(
      otpService.checkAndRecordResend('verify-account', 'email-hash-1'),
    ).rejects.toMatchObject({
      code: AuthErrorCode.AUTH_OTP_COOLDOWN,
    });

    jest.advanceTimersByTime(60_000);
    await otpService.checkAndRecordResend('verify-account', 'email-hash-1');

    jest.advanceTimersByTime(60_000);
    await otpService.checkAndRecordResend('verify-account', 'email-hash-1');

    jest.advanceTimersByTime(60_000);
    await expect(
      otpService.checkAndRecordResend('verify-account', 'email-hash-1'),
    ).rejects.toMatchObject({
      code: AuthErrorCode.AUTH_RATE_LIMITED,
    });
  });
});
