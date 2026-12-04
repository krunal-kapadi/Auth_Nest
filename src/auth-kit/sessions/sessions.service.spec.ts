import { JwtService } from '@nestjs/jwt';
import type { DataSource } from 'typeorm';
import { mergeWithDefaults } from '../auth-kit.options';
import { AuthErrorCode } from '../errors/auth-error-code.enum';
import { MemoryKvStore } from '../redis/memory-kv.store';
import type { RefreshToken } from '../tokens/refresh-token.entity';
import { TokenService } from '../tokens/token.service';
import type { BaseUser } from '../users/base-user.entity';
import type { UsersService } from '../users/users.service';
import { SessionsService } from './sessions.service';

describe('SessionsService', () => {
  const makeHarness = (overrides?: { refreshGraceSeconds?: number; maxActivePerUser?: number }) => {
    const options = mergeWithDefaults({
      jwt: {
        issuer: 'auth-kit',
        audience: 'app',
        accessSecret: 'a'.repeat(32),
        refreshSecret: 'b'.repeat(32),
      },
      otp: { pepper: 'c'.repeat(16) },
      tokens: {
        refreshGraceSeconds: overrides?.refreshGraceSeconds ?? 10,
      },
      sessions: {
        maxActivePerUser: overrides?.maxActivePerUser ?? 10,
      },
    });

    const rows = new Map<string, RefreshToken>();
    const user: BaseUser = {
      id: '550e8400-e29b-41d4-a716-446655440000',
      email: 'user@example.com',
      username: null,
      phone: null,
      passwordHash: 'hash',
      isVerified: true,
      verifiedAt: new Date(),
      passwordChangedAt: null,
      tokenVersion: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
      deletedAt: null,
    };

    const repo = {
      create: jest.fn((data: Partial<RefreshToken>) => ({
        ...data,
        createdAt: new Date(),
      })),
      save: jest.fn((row: RefreshToken) => {
        rows.set(row.id, row);
        return Promise.resolve(row);
      }),
      findOne: jest.fn(({ where }: { where: { tokenHash?: string } }) => {
        if (where.tokenHash) {
          for (const row of rows.values()) {
            if (row.tokenHash === where.tokenHash) {
              return Promise.resolve(row);
            }
          }
        }
        return Promise.resolve(null);
      }),
      find: jest.fn(({ where }: { where: { userId: string } }) => {
        const list = Array.from(rows.values())
          .filter(
            (r) =>
              r.userId === where.userId &&
              r.revokedAt === null &&
              r.expiresAt.getTime() > Date.now(),
          )
          .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
        return Promise.resolve(list);
      }),
      update: jest.fn(
        (
          criteria: { familyId?: string; userId?: string },
          patch: { revokedAt: Date; revokedReason: string },
        ) => {
          for (const row of rows.values()) {
            const matchFamily = criteria.familyId ? row.familyId === criteria.familyId : true;
            const matchUser = criteria.userId ? row.userId === criteria.userId : true;
            if (matchFamily && matchUser && row.revokedAt === null) {
              row.revokedAt = patch.revokedAt;
              row.revokedReason = patch.revokedReason;
            }
          }
          return Promise.resolve({ affected: 1 });
        },
      ),
    };

    const dataSource = {
      getRepository: jest.fn(() => repo),
      transaction: jest.fn((cb: (m: { getRepository: () => typeof repo }) => Promise<unknown>) =>
        cb({ getRepository: () => repo }),
      ),
    } as unknown as DataSource;

    const kv = new MemoryKvStore('test:');
    const tokenService = new TokenService(new JwtService(), options, kv);
    const usersService = {
      findActiveById: jest.fn().mockResolvedValue(user),
    } as unknown as UsersService;

    const service = new SessionsService(dataSource, tokenService, usersService, kv, options);
    return { service, rows, user };
  };

  beforeEach(() => {
    jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate'] });
    jest.setSystemTime(new Date('2026-12-04T00:00:00.000Z'));
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('rotates refresh token and allows retryable error inside 10s grace window without revoking family', async () => {
    const { service, rows, user } = makeHarness({ refreshGraceSeconds: 10 });

    const first = await service.createSession(user);
    const second = await service.rotateRefreshToken(first.refreshToken);
    expect(second.familyId).toBe(first.familyId);
    expect(second.refreshToken).not.toBe(first.refreshToken);

    // Reuse inside 10s grace window -> AUTH_REFRESH_INVALID, family still active
    jest.advanceTimersByTime(5_000);
    await expect(service.rotateRefreshToken(first.refreshToken)).rejects.toMatchObject({
      code: AuthErrorCode.AUTH_REFRESH_INVALID,
    });
    expect(rows.get(second.sessionId)?.revokedAt).toBeNull();

    // Reuse after 10s grace window -> AUTH_REFRESH_REUSED, whole family revoked
    jest.advanceTimersByTime(6_000);
    await expect(service.rotateRefreshToken(first.refreshToken)).rejects.toMatchObject({
      code: AuthErrorCode.AUTH_REFRESH_REUSED,
    });
    expect(rows.get(second.sessionId)?.revokedAt).not.toBeNull();
  });

  it('evicts oldest session family when maxActivePerUser cap is exceeded', async () => {
    const { service, rows, user } = makeHarness({ maxActivePerUser: 2 });

    const s1 = await service.createSession(user);
    jest.advanceTimersByTime(1_000);
    const s2 = await service.createSession(user);
    jest.advanceTimersByTime(1_000);
    const s3 = await service.createSession(user);

    expect(rows.get(s1.sessionId)?.revokedReason).toBe('max_sessions_exceeded');
    expect(rows.get(s2.sessionId)?.revokedAt).toBeNull();
    expect(rows.get(s3.sessionId)?.revokedAt).toBeNull();
  });
});
