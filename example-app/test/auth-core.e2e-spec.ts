import { Global, type INestApplication, Module, VersioningType } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DataSource } from 'typeorm';
import {
  AuthExceptionFilter,
  AuthKitModule,
  createAuthValidationPipe,
  LoginAttempt,
  ResponseEnvelopeInterceptor,
} from '@myscope/nestjs-auth-kit';
import { AppRegisterDto } from '../src/users/app-register.dto';
import { AppUser } from '../src/users/app-user.entity';

describe('Auth Core (e2e with extended user)', () => {
  let app: INestApplication;
  const users = new Map<string, AppUser>();

  beforeAll(async () => {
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
          id: '550e8400-e29b-41d4-a716-446655440000',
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
      transaction: jest.fn((cb: (manager: { getRepository: () => typeof fakeRepo }) => Promise<void>) =>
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
          features: { emailVerification: false },
          password: { hash: { memoryCost: 4096, timeCost: 2, parallelism: 1 } },
          hooks: {
            onRegister: (user, dto) => {
              (user as AppUser).fullName = (dto as AppRegisterDto).fullName ?? null;
            },
            serializeUser: (user) => ({
              fullName: (user as AppUser).fullName,
            }),
          },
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

  it('registers with extended DTO, logs in, and returns extended profile on /v1/auth/me', async () => {
    const httpServer = app.getHttpServer() as Parameters<typeof request>[0];

    await request(httpServer)
      .post('/v1/auth/register')
      .send({
        email: 'Krunal@Example.com',
        password: 'StrongP@ssw0rd!',
        fullName: 'Krunal K',
      })
      .expect(202);

    const loginRes = await request(httpServer)
      .post('/v1/auth/login')
      .send({
        identifier: 'krunal@example.com',
        password: 'StrongP@ssw0rd!',
      })
      .expect(200);

    const body = loginRes.body as {
      data: { accessToken: string; user: { email: string; fullName: string } };
    };
    expect(body.data.accessToken).toBeDefined();
    expect(body.data.user.email).toBe('krunal@example.com');
    expect(body.data.user.fullName).toBe('Krunal K');

    const meRes = await request(httpServer)
      .get('/v1/auth/me')
      .set('Authorization', `Bearer ${body.data.accessToken}`)
      .expect(200);

    const meBody = meRes.body as { data: { user: { fullName: string } } };
    expect(meBody.data.user.fullName).toBe('Krunal K');
  });

  it('rejects unauthenticated /v1/auth/me with AUTH_TOKEN_MISSING', async () => {
    const httpServer = app.getHttpServer() as Parameters<typeof request>[0];
    const res = await request(httpServer).get('/v1/auth/me').expect(401);
    const body = res.body as { code: string };
    expect(body.code).toBe('AUTH_TOKEN_MISSING');
  });
});
