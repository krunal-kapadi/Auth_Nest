import type { DataSource } from 'typeorm';
import { mergeWithDefaults } from '../auth-kit.options';
import { DeviceFingerprintService } from './device-fingerprint.service';

describe('DeviceFingerprintService', () => {
  const options = mergeWithDefaults({
    jwt: {
      issuer: 'auth-kit',
      audience: 'app',
      accessSecret: 'a'.repeat(32),
      refreshSecret: 'b'.repeat(32),
    },
    otp: { pepper: 'c'.repeat(16) },
    deviceFingerprint: { lookbackDays: 90, mode: 'subnet' },
  });

  it('computes identical fingerprint for same UA and /24 IPv4 subnet', () => {
    const ds = {} as DataSource;
    const svc = new DeviceFingerprintService(options, ds);

    const a = svc.compute(
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130.0.0.0 Safari/537.36',
      '192.168.1.10',
    );
    const b = svc.compute(
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130.0.1.5 Safari/537.36',
      '192.168.1.99',
    );
    const c = svc.compute(
      'Mozilla/5.0 (Macintosh; Intel Mac OS X) Firefox/129.0',
      '192.168.1.10',
    );

    expect(a.fingerprint).toBe(b.fingerprint);
    expect(a.fingerprint).not.toBe(c.fingerprint);
    expect(a.deviceName).toBe('Chrome 130 on Windows');
    expect(a.approxLocation).toBe('192.168.1.0/24');
  });

  it('skips new-device flag on first login and flags unseen device on subsequent logins', async () => {
    const refreshFind = jest.fn();
    const attemptCount = jest.fn();
    const ds = {
      getRepository: jest.fn((entity: { name?: string }) =>
        entity.name === 'RefreshToken' ? { find: refreshFind } : { count: attemptCount },
      ),
    } as unknown as DataSource;

    const svc = new DeviceFingerprintService(options, ds);

    // First login: no prior tokens/attempts -> false
    refreshFind.mockResolvedValueOnce([]);
    attemptCount.mockResolvedValueOnce(0);
    expect(await svc.isNewDevice('u1', 'fp-1')).toBe(false);

    // Subsequent login with unseen fingerprint -> true
    refreshFind.mockResolvedValueOnce([{ deviceFingerprint: 'fp-1' }]);
    attemptCount.mockResolvedValueOnce(1);
    expect(await svc.isNewDevice('u1', 'fp-2')).toBe(true);
  });
});
