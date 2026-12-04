import { Global, type INestApplication, Module, VersioningType } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DataSource } from 'typeorm';
import {
  AuthExceptionFilter,
  AuthKitModule,
  createAuthValidationPipe,
  LoginAttempt,
  RefreshToken,
  ResponseEnvelopeInterceptor,
} from '@myscope/nestjs-auth-kit';
import { AppRegisterDto } from '../src/users/app-register.dto';
import { AppUser } from '../src/users/app-user.entity';

describe('Auth Sessions & Refresh Rotation (e2e)', () => {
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
          id: '550e8400-e29b-41d4-a716-446655440002',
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
      create: jest.fn((data: Partial<RefreshToken>) => ({
        ...data,
        createdAt: new Date(),
      })),
      save: jest.fn((row: RefreshToken) => {
        refreshTokens.set(row.id, row);
        return Promise.resolve(row);
      }),
      findOne: jest.fn(
        ({
          where,
        }: {
          where:
          | { tokenHash?: string }
          | Array<{ id?: string; familyId?: string; userId?: string }>;
        }) => {
          if (Array.isArray(where)) {
            for (const row of refreshTokens.values()) {
              for (const cond of where) {
                if (
                  row.revokedAt === null &&
                  row.userId === cond.userId &&
                  (row.id === cond.id || row.familyId === cond.familyId)
                ) {
                  return Promise.resolve(row);
                }
              }
            }
            return Promise.resolve(null);
          }
          if (where.tokenHash) {
            for (const row of refreshTokens.values()) {
              if (row.tokenHash === where.tokenHash) {
                return Promise.resolve(row);
              }
            }
          }
          return Promise.resolve(null);
        },
      ),
      find: jest.fn(({ where }: { where: { userId: string } }) => {
        const list = Array.from(refreshTokens.values()).filter(
          (r) =>
            r.userId === where.userId &&
            r.revokedAt === null &&
            r.expiresAt.getTime() > Date.now(),
        );
        return Promise.resolve(list);
      }),
      update: jest.fn(
        (
          criteria: { familyId?: string; userId?: string },
          patch: { revokedAt: Date; revokedReason: string },
        ) => {
          for (const row of refreshTokens.values()) {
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
          cb({
            getRepository: (e: unknown) =>
              e === RefreshToken ? fakeRefreshRepo : fakeUserRepo,
          }),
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
          otp: { pepper: 'c'.repeat(16) },
          tokens: { refreshGraceSeconds: 0 },
          redis: { fallback: 'memory' },
          features: { emailVerification: false, accessBlacklist: true },
          password: { hash: { memoryCost: 4096, timeCost: 2, parallelism: 1 } },
        }),
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
    app.useGlobalPipes(createAuthValidationPipe());
    app.useGlobalFilters(new AuthExceptionFilter());
    app.useGlobalInterceptors(new ResponseEnvelopeInterceptor());
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('rotates refresh token, revokes family on reuse, lists sessions, and logs out', async () => {
    const httpServer = app.getHttpServer() as Parameters<typeof request>[0];

    await request(httpServer)
      .post('/v1/auth/register')
      .send({
        email: 'sessions@example.com',
        password: 'StrongP@ssw0rd!',
      })
      .expect(202);

    const loginRes = await request(httpServer)
      .post('/v1/auth/login')
      .send({
        identifier: 'sessions@example.com',
        password: 'StrongP@ssw0rd!',
      })
      .expect(200);

    const loginBody = loginRes.body as {
      data: { accessToken: string; refreshToken: string };
    };
    const rt1 = loginBody.data.refreshToken;
    const at1 = loginBody.data.accessToken;

    const sessionsRes = await request(httpServer)
      .get('/v1/auth/sessions')
      .set('Authorization', `Bearer ${at1}`)
      .expect(200);
    expect(
      (sessionsRes.body as { data: { sessions: unknown[] } }).data.sessions,
    ).toHaveLength(1);

    // Refresh rotation
    const refreshRes = await request(httpServer)
      .post('/v1/auth/refresh')
      .send({ refreshToken: rt1 })
      .expect(200);
    const rt2 = (refreshRes.body as { data: { refreshToken: string } }).data.refreshToken;
    expect(rt2).not.toBe(rt1);

    // Reuse rt1 (grace=0) -> AUTH_REFRESH_REUSED, family revoked
    const reuseRes = await request(httpServer)
      .post('/v1/auth/refresh')
      .send({ refreshToken: rt1 })
      .expect(401);
    expect((reuseRes.body as { code: string }).code).toBe('AUTH_REFRESH_REUSED');

    // rt2 is now also revoked!
    await request(httpServer)
      .post('/v1/auth/refresh')
      .send({ refreshToken: rt2 })
      .expect(401);

    // Logout blacklists access token when accessBlacklist=true
    await request(httpServer)
      .post('/v1/auth/logout')
      .set('Authorization', `Bearer ${at1}`)
      .expect(204);

    const afterLogout = await request(httpServer)
      .get('/v1/auth/me')
      .set('Authorization', `Bearer ${at1}`)
      .expect(401);
    expect((afterLogout.body as { code: string }).code).toBe('AUTH_TOKEN_REVOKED');
  });
});
