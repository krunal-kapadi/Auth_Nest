import type { DataSource } from 'typeorm';
import type { BaseUser } from '../users/base-user.entity';
import { seedAdmin } from './seed-admin';

describe('seedAdmin', () => {
  const baseOptions = {
    nodeEnv: 'development' as const,
    jwt: {
      issuer: 'auth-kit',
      audience: 'app',
      accessSecret: 'a'.repeat(32),
      refreshSecret: 'b'.repeat(32),
    },
    otp: { pepper: 'c'.repeat(16) },
    password: { hash: { memoryCost: 4096, timeCost: 2, parallelism: 1 } },
  };

  it('refuses to run in production without force or allowInProduction', async () => {
    const ds = {} as DataSource;
    await expect(
      seedAdmin({
        dataSource: ds,
        authKitOptions: { ...baseOptions, nodeEnv: 'production' },
        email: 'admin@example.com',
        password: 'StrongP@ssw0rd!',
      }),
    ).rejects.toThrow(/production/);
  });

  it('creates verified user idempotently and supports resetPassword', async () => {
    const state: { stored: BaseUser | null } = { stored: null };
    const repo = {
      findOne: jest.fn(() => Promise.resolve(state.stored)),
      create: jest.fn((d: Partial<BaseUser>) => ({ id: 'admin-1', ...d }) as BaseUser),
      save: jest.fn((u: BaseUser) => {
        state.stored = u;
        return Promise.resolve(u);
      }),
    };
    const ds = {
      transaction: jest.fn((cb: (m: { getRepository: () => typeof repo }) => Promise<unknown>) =>
        cb({ getRepository: () => repo }),
      ),
    } as unknown as DataSource;

    const r1 = await seedAdmin({
      dataSource: ds,
      authKitOptions: baseOptions,
      email: 'Admin@Example.com',
      password: 'StrongP@ssw0rd!',
    });
    expect(r1.action).toBe('created');
    expect(state.stored?.isVerified).toBe(true);

    const r2 = await seedAdmin({
      dataSource: ds,
      authKitOptions: baseOptions,
      email: 'admin@example.com',
      password: 'StrongP@ssw0rd!',
    });
    expect(r2.action).toBe('noop');

    const r3 = await seedAdmin({
      dataSource: ds,
      authKitOptions: baseOptions,
      email: 'admin@example.com',
      password: 'NewStrongP@ssw0rd2!',
      resetPassword: true,
    });
    expect(r3.action).toBe('updated');
    expect(state.stored?.tokenVersion).toBe(1);
  });
});
