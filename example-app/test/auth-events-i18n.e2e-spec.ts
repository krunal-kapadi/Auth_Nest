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
  I18nService,
  LoginAttempt,
  type MailProvider,
  RefreshToken,
  ResponseEnvelopeInterceptor,
  type SendMailPayload,
} from '@myscope/nestjs-auth-kit';
import { AppRegisterDto } from '../src/users/app-register.dto';
import { AppUser } from '../src/users/app-user.entity';

describe('Auth Events, i18n & New Device Email (e2e)', () => {
  let app: INestApplication;
  const users = new Map<string, AppUser>();
  const refreshTokens = new Map<string, RefreshToken>();
  const sentMails: SendMailPayload[] = [];
  const emittedEvents: Array<{ name: string; payload: Record<string, unknown> }> = [];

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
          id: '550e8400-e29b-41d4-a716-446655440005',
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
      find: jest.fn(({ where }: { where: { userId: string } }) =>
        Promise.resolve(
          Array.from(refreshTokens.values()).filter((r) => r.userId === where.userId),
        ),
      ),
      update: jest.fn(() => Promise.resolve({ affected: 0 })),
    };

    const fakeAttemptRepo = {
      create: jest.fn((d: unknown) => d),
      save: jest.fn(() => Promise.resolve({})),
      count: jest.fn(() => Promise.resolve(0)),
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
              e === RefreshToken
                ? fakeRefreshRepo
                : e === LoginAttempt
                  ? fakeAttemptRepo
                  : fakeUserRepo,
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
          features: { emailVerification: false, newDeviceEmail: true },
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
    app.useGlobalFilters(new AuthExceptionFilter(app.get(I18nService)));
    app.useGlobalInterceptors(new ResponseEnvelopeInterceptor());

    const emitter = app.get(EventEmitter2);
    for (const eventName of Object.values(AUTH_EVENTS)) {
      emitter.on(eventName, (payload: Record<string, unknown>) => {
        emittedEvents.push({ name: eventName, payload });
      });
    }

    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('emits typed events without secrets, sends new-device email in Hindi locale, and translates error messages', async () => {
    const httpServer = app.getHttpServer() as Parameters<typeof request>[0];

    await request(httpServer)
      .post('/v1/auth/register')
      .send({ email: 'events@example.com', password: 'StrongP@ssw0rd!' })
      .expect(202);

    expect(emittedEvents.some((e) => e.name === AUTH_EVENTS.USER_REGISTERED)).toBe(true);

    // First login (Chrome) -> no new-device email
    await request(httpServer)
      .post('/v1/auth/login')
      .set('User-Agent', 'Mozilla/5.0 Chrome/130.0.0.0')
      .send({ identifier: 'events@example.com', password: 'StrongP@ssw0rd!' })
      .expect(200);

    expect(emittedEvents.some((e) => e.name === AUTH_EVENTS.USER_LOGGED_IN)).toBe(true);
    expect(emittedEvents.some((e) => e.name === AUTH_EVENTS.USER_NEW_DEVICE_LOGIN)).toBe(false);

    // Second login from different UA (Firefox) with x-lang: hi -> sends new-device email in Hindi
    await request(httpServer)
      .post('/v1/auth/login')
      .set('User-Agent', 'Mozilla/5.0 Firefox/129.0')
      .set('x-lang', 'hi')
      .send({ identifier: 'events@example.com', password: 'StrongP@ssw0rd!' })
      .expect(200);

    expect(emittedEvents.some((e) => e.name === AUTH_EVENTS.USER_NEW_DEVICE_LOGIN)).toBe(true);
    const newDeviceMail = sentMails.find((m) => m.text.includes('Firefox 129'));
    expect(newDeviceMail).toBeDefined();
    expect(newDeviceMail?.text).toContain('नया डिवाइस साइन-इन');

    // Translated error message with unchanged error code
    const errRes = await request(httpServer)
      .post('/v1/auth/login')
      .set('Accept-Language', 'hi-IN')
      .send({ identifier: 'events@example.com', password: 'WrongPassword1!' })
      .expect(401);

    const errBody = errRes.body as { code: string; message: string };
    expect(errBody.code).toBe('AUTH_INVALID_CREDENTIALS');
    expect(errBody.message).toBe('अमान्य क्रेडेंशियल');

    // Verify no event payload leaks password or passwordHash
    const serializedEvents = JSON.stringify(emittedEvents);
    expect(serializedEvents).not.toContain('StrongP@ssw0rd!');
    expect(serializedEvents).not.toContain('passwordHash');
  });
});
