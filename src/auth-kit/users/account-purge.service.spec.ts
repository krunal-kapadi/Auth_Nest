import type { Repository } from 'typeorm';
import { mergeWithDefaults } from '../auth-kit.options';
import { AccountPurgeService } from './account-purge.service';
import type { BaseUser } from './base-user.entity';

describe('AccountPurgeService', () => {
  it('anonymizes expired soft-deleted accounts in batches and is idempotent', async () => {
    const expiredUser: BaseUser = {
      id: 'user-1',
      email: 'old@example.com',
      username: 'olduser',
      phone: '+919876543210',
      passwordHash: 'secret-hash',
      isVerified: true,
      verifiedAt: new Date(),
      passwordChangedAt: null,
      tokenVersion: 1,
      createdAt: new Date(),
      updatedAt: new Date(),
      deletedAt: new Date(Date.now() - 31 * 24 * 60 * 60 * 1000),
    };

    const findMock = jest
      .fn()
      .mockResolvedValueOnce([expiredUser])
      .mockResolvedValueOnce([]);
    const saveMock = jest.fn().mockResolvedValue([expiredUser]);

    const repo = {
      find: findMock,
      save: saveMock,
    } as unknown as Repository<BaseUser>;

    const options = mergeWithDefaults({
      jwt: {
        issuer: 'auth-kit',
        audience: 'app',
        accessSecret: 'a'.repeat(32),
        refreshSecret: 'b'.repeat(32),
      },
      otp: { pepper: 'c'.repeat(16) },
      accountDeletion: { reRegisterGraceDays: 30 },
    });

    const service = new AccountPurgeService(repo, options);
    const count1 = await service.purgeExpiredDeletedAccounts();
    expect(count1).toBe(1);
    expect(expiredUser.email).toBe('deleted-user-1@anonymized.local');
    expect(expiredUser.username).toBeNull();
    expect(expiredUser.phone).toBeNull();
    expect(expiredUser.passwordHash).toBe('');
    expect(expiredUser.tokenVersion).toBe(2);

    const count2 = await service.purgeExpiredDeletedAccounts();
    expect(count2).toBe(0);
  });
});
