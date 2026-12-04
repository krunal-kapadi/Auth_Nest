import { Global, type INestApplication, Module, VersioningType } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DataSource } from 'typeorm';
import {
  AUTH_EVENTS,
  AuthExceptionFilter,
  AuthKitModule,
  createAuthValidationPipe,
  LoginAttempt,
  type MailProvider,
  RefreshToken,
  ResponseEnvelopeInterceptor,
  type SendMailPayload,
} from '@myscope/nestjs-auth-kit';
import { AppRegisterDto } from '../src/users/app-register.dto';
import { AppUser } from '../src/users/app-user.entity';

describe('Auth Recovery & Account Management (e2e)', () => {
  let app: INestApplication;
  const users = new Map<string, AppUser>();
  const refreshTokens = new Map<string, RefreshToken>();
  const sentMails: SendMailPayload[] = [];
  const emittedEvents: Array<{ name: string; payload: unknown }> = [];

  beforeAll(async () => {
    const fakeMailProvider: MailProvider = {
      send: (payload: SendMailPayload) => {
        sentMails.push(payload);
        return Promise.resolve();
      },
    };

    const fakeUserRepo = {
      target: AppUser,
      findOne: jest.fn(({ where }: { where: Partial<AppUser> }) => {
        for (const u of users.values()) {
          if (where.id && u.id === where.id && (where.deletedAt === undefined || u.deletedAt === null)) {
            return Promise.resolve(u);
          }
          if (where.email && u.email === where.email) {
            return Promise.resolve(u);
          }
        }
        return Promise.resolve(null);
      }),
      exists: jest.fn(({ where }: { where: Partial<AppUser> }) => {
        for (const u of users.values()) {
          if (where.email && u.email === where.email && u.deletedAt === null) {
            return Promise.resolve(true);
          }
        }
        return Promise.resolve(false);
      }),
      create: jest.fn((data: Partial<AppUser>) => {
        const user = new AppUser();
        Object.assign(user, {
          id: '550e8400-e29b-41d4-a716-446655440003',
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
      findOne: jest.fn(({ where }: { where: { id?: string; userId?: string } }) => {
        for (const row of refreshTokens.values()) {
          if (row.id === where.id && row.userId === where.userId && row.revokedAt === null) {
            return Promise.resolve(row);
          }
        }
        return Promise.resolve(null);
      }),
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
          criteria: { userId?: string; familyId?: unknown },
          patch: { revokedAt: Date; revokedReason: string },
        ) => {
          for (const row of refreshTokens.values()) {
            const matchUser = criteria.userId ? row.userId === criteria.userId : true;
            if (matchUser && row.revokedAt === null) {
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
          redis: { fallback: 'memory' },
          features: { emailVerification: false },
          mail: {
            provider: fakeMailProvider,
            from: 'noreply@example.com',
            appName: 'ExampleApp',
          },
          password: { hash: { memoryCost: 4096, timeCost: 2, parallelism: 1 } },
        }),
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
    app.useGlobalPipes(createAuthValidationPipe());
    app.useGlobalFilters(new AuthExceptionFilter());
    app.useGlobalInterceptors(new ResponseEnvelopeInterceptor());

    const emitter = app.get(EventEmitter2);
    emitter.on(AUTH_EVENTS.USER_DELETED, (payload) => {
      emittedEvents.push({ name: AUTH_EVENTS.USER_DELETED, payload });
    });

    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('forgot-password -> reset-password revokes old tokens; change-password -> change-email -> delete account', async () => {
    const httpServer = app.getHttpServer() as Parameters<typeof request>[0];

    await request(httpServer)
      .post('/v1/auth/register')
      .send({
        email: 'recover@example.com',
        password: 'StrongP@ssw0rd1!',
      })
      .expect(202);

    const login1 = await request(httpServer)
      .post('/v1/auth/login')
      .send({
        identifier: 'recover@example.com',
        password: 'StrongP@ssw0rd1!',
      })
      .expect(200);
    const oldToken = (login1.body as { data: { accessToken: string } }).data.accessToken;

    // Forgot password
    await request(httpServer)
      .post('/v1/auth/forgot-password')
      .send({ email: 'recover@example.com' })
      .expect(202);

    const resetMail = sentMails.find((m) => m.subject.includes('Reset your password'));
    const resetOtp = /(\d{6})/.exec(resetMail?.text ?? '')?.[1] ?? '';

    await request(httpServer)
      .post('/v1/auth/reset-password')
      .send({
        email: 'recover@example.com',
        otp: resetOtp,
        newPassword: 'NewStrongP@ssw0rd2!',
      })
      .expect(200);

    // Old token is now unusable due to tokenVersion++
    await request(httpServer)
      .get('/v1/auth/me')
      .set('Authorization', `Bearer ${oldToken}`)
      .expect(401);

    // Login with new password
    const login2 = await request(httpServer)
      .post('/v1/auth/login')
      .send({
        identifier: 'recover@example.com',
        password: 'NewStrongP@ssw0rd2!',
      })
      .expect(200);
    const at2 = (login2.body as { data: { accessToken: string } }).data.accessToken;

    // Change password (same-as-old rejected)
    await request(httpServer)
      .post('/v1/auth/change-password')
      .set('Authorization', `Bearer ${at2}`)
      .send({
        currentPassword: 'NewStrongP@ssw0rd2!',
        newPassword: 'NewStrongP@ssw0rd2!',
      })
      .expect(400);

    await request(httpServer)
      .post('/v1/auth/change-password')
      .set('Authorization', `Bearer ${at2}`)
      .send({
        currentPassword: 'NewStrongP@ssw0rd2!',
        newPassword: 'NewStrongP@ssw0rd3!',
      })
      .expect(200);

    // Current session stays active (revokeAllOnPasswordChange=false)
    await request(httpServer)
      .get('/v1/auth/me')
      .set('Authorization', `Bearer ${at2}`)
      .expect(200);

    // Change email -> confirm
    await request(httpServer)
      .post('/v1/auth/change-email')
      .set('Authorization', `Bearer ${at2}`)
      .send({
        newEmail: 'updated@example.com',
        currentPassword: 'NewStrongP@ssw0rd3!',
      })
      .expect(202);

    const changeEmailMail = sentMails.find((m) => m.to === 'updated@example.com');
    const changeOtp = /(\d{6})/.exec(changeEmailMail?.text ?? '')?.[1] ?? '';

    await request(httpServer)
      .post('/v1/auth/change-email/confirm')
      .set('Authorization', `Bearer ${at2}`)
      .send({ otp: changeOtp })
      .expect(200);

    expect(sentMails.some((m) => m.to === 'recover@example.com' && m.subject.includes('email address was changed'))).toBe(true);

    // Delete account
    await request(httpServer)
      .delete('/v1/auth/account')
      .set('Authorization', `Bearer ${at2}`)
      .send({ currentPassword: 'NewStrongP@ssw0rd3!' })
      .expect(204);

    expect(emittedEvents.some((e) => e.name === AUTH_EVENTS.USER_DELETED)).toBe(true);

    // Login after delete fails
    await request(httpServer)
      .post('/v1/auth/login')
      .send({
        identifier: 'updated@example.com',
        password: 'NewStrongP@ssw0rd3!',
      })
      .expect(401);
  });
});
