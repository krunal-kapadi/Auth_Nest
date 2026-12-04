import type { DataSource } from 'typeorm';
import { mergeWithDefaults } from '../auth-kit.options';
import { AuthErrorCode } from '../errors/auth-error-code.enum';
import { MemoryKvStore } from '../redis/memory-kv.store';
import { LockoutService } from './lockout.service';

describe('LockoutService', () => {
  const makeService = () => {
    const options = mergeWithDefaults({
      jwt: {
        issuer: 'auth-kit',
        audience: 'app',
        accessSecret: 'a'.repeat(32),
        refreshSecret: 'b'.repeat(32),
      },
      otp: { pepper: 'c'.repeat(16) },
      lockout: {
        maxAttempts: 5,
        windowSeconds: 900,
        lockSeconds: 900,
        identifierBackstopMaxAttempts: 20,
        identifierBackstopWindowSeconds: 3600,
        ipMaxAttempts: 30,
        ipWindowSeconds: 900,
        ipLockSeconds: 900,
      },
    });

    const kv = new MemoryKvStore('test:');
    const repo = {
      create: jest.fn((x: unknown) => x),
      save: jest.fn().mockResolvedValue({}),
    };
    const dataSource = {
      getRepository: jest.fn(() => repo),
    } as unknown as DataSource;

    return { service: new LockoutService(kv, options, dataSource) };
  };

  it('locks identifier+IP after 5 failures and resets on success', async () => {
    const { service } = makeService();
    for (let i = 0; i < 5; i += 1) {
      await service.recordAttempt({
        identifier: 'user@example.com',
        ip: '1.2.3.4',
        userId: 'u1',
        userAgent: null,
        success: false,
      });
    }

    await expect(service.assertNotLocked('user@example.com', '1.2.3.4')).rejects.toMatchObject({
      code: AuthErrorCode.AUTH_ACCOUNT_LOCKED,
    });

    // Different IP is not locked
    await expect(service.assertNotLocked('user@example.com', '5.6.7.8')).resolves.toBeUndefined();

    // Success resets pair lock
    await service.recordAttempt({
      identifier: 'user@example.com',
      ip: '1.2.3.4',
      userId: 'u1',
      userAgent: null,
      success: true,
    });
    await expect(service.assertNotLocked('user@example.com', '1.2.3.4')).resolves.toBeUndefined();
  });

  it('triggers adaptive captcha backstop after 20 identifier failures across IPs', async () => {
    const { service } = makeService();
    for (let i = 0; i < 20; i += 1) {
      await service.recordAttempt({
        identifier: 'victim@example.com',
        ip: `10.0.0.${String(i + 1)}`,
        userId: 'u2',
        userAgent: null,
        success: false,
      });
    }

    expect(await service.requiresAdaptiveCaptcha('victim@example.com')).toBe(true);
  });
});
