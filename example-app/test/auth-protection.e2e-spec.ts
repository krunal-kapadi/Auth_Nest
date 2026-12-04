import { Global, type INestApplication, Module, VersioningType } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DataSource } from 'typeorm';
import {
  applyAuthKitSecurity,
  AuthExceptionFilter,
  AuthKitModule,
  createAuthValidationPipe,
  LoginAttempt,
  RefreshToken,
  ResponseEnvelopeInterceptor,
} from '@myscope/nestjs-auth-kit';
import { AppRegisterDto } from '../src/users/app-register.dto';
import { AppUser } from '../src/users/app-user.entity';

describe('Auth Protection (Rate Limit, Lockout, CSRF, Helmet) (e2e)', () => {
  let app: INestApplication;
  const users = new Map<string, AppUser>();
  const refreshTokens = new Map<string, RefreshToken>();

  beforeAll(async () => {
    const fakeUserRepo = {
      target: AppUser,
      findOne: jest.fn(({ where }: { where: Partial<AppUser> }) => {
        for (const u of users.values()) {
          if (where.id && u.id === where.id && u.deletedAt === null) {
            return Promise.resolve(u);
          }
          if (where.email && u.email === where.email) {
            return Promise.resolve(u);
          }
        }
        return Promise.resolve(null);
      }),
      exists: jest.fn(() => Promise.resolve(false)),
      create: jest.fn((data: Partial<AppUser>) => {
        const user = new AppUser();
        Object.assign(user, {
          id: '550e8400-e29b-41d4-a716-446655440004',
          username: null,
          phone: null,
          tokenVersion: 0,
          createdAt: new Date(),
          updatedAt: new Date(),
          deletedAt: null,
          fullName: null,
          ...data,
        });
        return user;
      }),
      save: jest.fn((user: AppUser) => {
        users.set(user.id, user);
        return Promise.resolve(user);
      }),
    };

    const fakeRefreshRepo = {
      create: jest.fn((data: Partial<RefreshToken>) => ({ ...data, createdAt: new Date() })),
      save: jest.fn((row: RefreshToken) => {
        refreshTokens.set(row.id, row);
        return Promise.resolve(row);
      }),
      findOne: jest.fn(() => Promise.resolve(null)),
      find: jest.fn(() => Promise.resolve([])),
      update: jest.fn(() => Promise.resolve({ affected: 0 })),
    };

    const fakeAttemptRepo = {
      create: jest.fn((d: unknown) => d),
      save: jest.fn(() => Promise.resolve({})),
    };

    const fakeDataSource = {
      query: jest.fn(() => Promise.resolve([{ '?column?': 1 }])),
      getRepository: jest.fn((entity: unknown) => {
        if (entity === RefreshToken) {
          return fakeRefreshRepo;
        }
        if (entity === LoginAttempt) {
          return fakeAttemptRepo;
        }
        return fakeUserRepo;
      }),
      transaction: jest.fn(
        (cb: (manager: { getRepository: (e: unknown) => unknown }) => Promise<unknown>) =>
          cb({ getRepository: () => fakeUserRepo }),
      ),
    };

    @Global()
    @Module({
      providers: [{ provide: DataSource, useValue: fakeDataSource }],
      exports: [DataSource],
    })
    class FakeTypeOrmModule { }

    const moduleRef = await Test.createTestingModule({
      imports: [
        FakeTypeOrmModule,
        AuthKitModule.forRoot({
          nodeEnv: 'test',
          userEntity: AppUser,
          registerDto: AppRegisterDto,
          jwt: {
            accessSecret: 'a'.repeat(32),
            refreshSecret: 'b'.repeat(32),
            issuer: 'auth-kit',
            audience: 'example-app',
          },
          delivery: {
            mode: 'cookie',
            cookie: { secure: false },
          },
          otp: { pepper: 'c'.repeat(16) },
          lockout: { maxAttempts: 3, windowSeconds: 60, lockSeconds: 60 },
          throttle: { ttlMs: 60_000, limit: 100 },
          redis: { fallback: 'memory' },
          features: { emailVerification: false, cookieMode: true, lockout: true },
          password: { hash: { memoryCost: 4096, timeCost: 2, parallelism: 1 } },
        }),
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
    applyAuthKitSecurity(app, { trustProxy: 1 });
    app.useGlobalPipes(createAuthValidationPipe());
    app.useGlobalFilters(new AuthExceptionFilter());
    app.useGlobalInterceptors(new ResponseEnvelopeInterceptor());
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('enforces CSRF in cookie mode and locks account after repeated failed logins with Retry-After', async () => {
    const httpServer = app.getHttpServer() as Parameters<typeof request>[0];

    // Forged POST without CSRF -> 403 AUTH_CSRF_INVALID
    const noCsrf = await request(httpServer)
      .post('/v1/auth/register')
      .send({ email: 'protect@example.com', password: 'StrongP@ssw0rd!' })
      .expect(403);
    expect((noCsrf.body as { code: string }).code).toBe('AUTH_CSRF_INVALID');

    // Obtain CSRF token
    const csrfRes = await request(httpServer).get('/v1/auth/csrf').expect(200);
    const csrfToken = (csrfRes.body as { data: { csrfToken: string } }).data.csrfToken;
    const rawCookies = csrfRes.headers['set-cookie'];
    const cookies: string[] = Array.isArray(rawCookies)
      ? rawCookies
      : typeof rawCookies === 'string'
        ? [rawCookies]
        : [];

    // Register with CSRF
    await request(httpServer)
      .post('/v1/auth/register')
      .set('Cookie', cookies)
      .set('x-csrf-token', csrfToken)
      .send({ email: 'protect@example.com', password: 'StrongP@ssw0rd!' })
      .expect(202);

    // 3 failed logins -> 4th attempt returns 423 AUTH_ACCOUNT_LOCKED + Retry-After header
    for (let i = 0; i < 3; i += 1) {
      await request(httpServer)
        .post('/v1/auth/login')
        .set('Cookie', cookies)
        .set('x-csrf-token', csrfToken)
        .send({ identifier: 'protect@example.com', password: 'WrongPassword1!' })
        .expect(401);
    }

    const lockedRes = await request(httpServer)
      .post('/v1/auth/login')
      .set('Cookie', cookies)
      .set('x-csrf-token', csrfToken)
      .send({ identifier: 'protect@example.com', password: 'StrongP@ssw0rd!' })
      .expect(423);
    expect((lockedRes.body as { code: string }).code).toBe('AUTH_ACCOUNT_LOCKED');
    expect(lockedRes.headers['retry-after']).toBeDefined();
  });
});
