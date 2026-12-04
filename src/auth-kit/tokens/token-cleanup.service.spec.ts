import type { DataSource } from 'typeorm';
import { mergeWithDefaults } from '../auth-kit.options';
import { TokenCleanupService } from './token-cleanup.service';

describe('TokenCleanupService', () => {
  it('deletes expired and old revoked refresh tokens', async () => {
    const deleteMock = jest.fn().mockResolvedValue({ affected: 3 });
    const dataSource = {
      getRepository: jest.fn(() => ({ delete: deleteMock })),
    } as unknown as DataSource;

    const options = mergeWithDefaults({
      jwt: {
        issuer: 'auth-kit',
        audience: 'app',
        accessSecret: 'a'.repeat(32),
        refreshSecret: 'b'.repeat(32),
      },
      otp: { pepper: 'c'.repeat(16) },
      tokens: { cleanupRetentionDays: 7 },
    });

    const service = new TokenCleanupService(dataSource, options, null);
    const deleted = await service.cleanupExpiredAndRevoked();

    expect(deleted).toBe(6);
    expect(deleteMock).toHaveBeenCalledTimes(3);
  });
});
