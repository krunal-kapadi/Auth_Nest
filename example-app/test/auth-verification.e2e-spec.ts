import { Global, type INestApplication, Module, VersioningType } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DataSource } from 'typeorm';
import {
  AuthExceptionFilter,
  AuthKitModule,
  createAuthValidationPipe,
  LoginAttempt,
  type MailProvider,
  ResponseEnvelopeInterceptor,
  type SendMailPayload,
} from '@myscope/nestjs-auth-kit';
import { AppRegisterDto } from '../src/users/app-register.dto';
import { AppUser } from '../src/users/app-user.entity';

describe('Auth Verification Flow (e2e)', () => {
  let app: INestApplication;
  const users = new Map<string, AppUser>();
  const sentMails: SendMailPayload[] = [];

  beforeAll(async () => {
    const fakeMailProvider: MailProvider = {
      send: (payload: SendMailPayload) => {
        sentMails.push(payload);
        return Promise.resolve();
      },
    };

    const fakeRepo = {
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
      find: jest.fn(() => Promise.resolve([])),
      update: jest.fn(() => Promise.resolve({ affected: 0 })),
      create: jest.fn((data: Partial<AppUser>) => {
        const user = new AppUser();
        Object.assign(user, {
          id: '550e8400-e29b-41d4-a716-446655440001',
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

    const fakeAttemptRepo = {
      create: jest.fn((d: unknown) => d),
      save: jest.fn(() => Promise.resolve({})),
    };

    const fakeDataSource = {
      query: jest.fn(() => Promise.resolve([{ '?column?': 1 }])),
      getRepository: jest.fn((entity: unknown) =>
        entity === LoginAttempt ? fakeAttemptRepo : fakeRepo,
      ),
      transaction: jest.fn(
        (cb: (manager: { getRepository: () => typeof fakeRepo }) => Promise<void>) =>
          cb({ getRepository: () => fakeRepo }),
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
          features: { emailVerification: true },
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
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('registers -> blocks unverified login -> verifies OTP -> logs in -> enforces resend cooldown', async () => {
    const httpServer = app.getHttpServer() as Parameters<typeof request>[0];

    await request(httpServer)
      .post('/v1/auth/register')
      .send({
        email: 'verify@example.com',
        password: 'StrongP@ssw0rd!',
      })
      .expect(202);

    expect(sentMails).toHaveLength(1);
    const otpMatch = /(\d{6})/.exec(sentMails[0]?.text ?? '');
    expect(otpMatch).not.toBeNull();
    const otp = otpMatch?.[1] ?? '';

    const blockedLogin = await request(httpServer)
      .post('/v1/auth/login')
      .send({
        identifier: 'verify@example.com',
        password: 'StrongP@ssw0rd!',
      })
      .expect(403);
    expect((blockedLogin.body as { code: string }).code).toBe('AUTH_ACCOUNT_NOT_VERIFIED');

    await request(httpServer)
      .post('/v1/auth/verify-account')
      .send({
        email: 'verify@example.com',
        otp,
      })
      .expect(200);

    expect(sentMails).toHaveLength(2);
    expect(sentMails[1]?.subject).toContain('Welcome');

    const loginRes = await request(httpServer)
      .post('/v1/auth/login')
      .send({
        identifier: 'verify@example.com',
        password: 'StrongP@ssw0rd!',
      })
      .expect(200);
    expect((loginRes.body as { data: { accessToken: string } }).data.accessToken).toBeDefined();

    await request(httpServer)
      .post('/v1/auth/resend-otp')
      .send({ email: 'other@example.com' })
      .expect(202);

    const cooldownRes = await request(httpServer)
      .post('/v1/auth/resend-otp')
      .send({ email: 'other@example.com' })
      .expect(429);
    expect((cooldownRes.body as { code: string }).code).toBe('AUTH_OTP_COOLDOWN');
  });
});
