# @myscope/nestjs-auth-kit

Reusable NestJS Authentication Kit built on **NestJS 10 · TypeORM · PostgreSQL · Redis · BullMQ · JWT · Swagger**.

> **Note:** Replace `@myscope` with your organization's npm scope in `src/auth-kit/package.json` and `.npmrc` before publishing.

## 1. Installation (GitHub Packages)

Create `.npmrc` in your consuming project (see `.npmrc.example`):

```ini
@myscope:registry=https://npm.pkg.github.com
//npm.pkg.github.com/:_authToken=${NODE_AUTH_TOKEN}
```

Export `NODE_AUTH_TOKEN` (a GitHub PAT with `read:packages`) and install:

```bash
npm install @myscope/nestjs-auth-kit
```

### Alternative: Git Submodule
```bash
git submodule add <repo-url> libs/auth-kit
```
Map `"@myscope/nestjs-auth-kit": ["libs/auth-kit/src/auth-kit/index.ts"]` in your `tsconfig.json`.

## 2. Quick Start (`AuthKitModule.forRootAsync`)

```ts
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import {
  AuthKitModule,
  AuthKitNamingStrategy,
  RefreshToken,
  LoginAttempt,
  validateEnv,
} from '@myscope/nestjs-auth-kit';
import { AUTH_KIT_MIGRATIONS } from '@myscope/nestjs-auth-kit/migrations';
import { AppUser } from './users/app-user.entity';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnv }),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        type: 'postgres',
        url: config.getOrThrow('DATABASE_URL'),
        synchronize: false,
        namingStrategy: new AuthKitNamingStrategy('auth_'),
        entities: [AppUser, RefreshToken, LoginAttempt],
        migrations: [...AUTH_KIT_MIGRATIONS],
      }),
    }),
    AuthKitModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        userEntity: AppUser,
        jwt: {
          accessSecret: config.getOrThrow('JWT_ACCESS_SECRET'),
          refreshSecret: config.getOrThrow('JWT_REFRESH_SECRET'),
          issuer: config.getOrThrow('JWT_ISSUER'),
          audience: config.getOrThrow('JWT_AUDIENCE'),
        },
        otp: { pepper: config.getOrThrow('OTP_PEPPER') },
        redis: { url: config.getOrThrow('REDIS_URL') },
      }),
    }),
  ],
})
export class AppModule {}
```

## 3. Extending `BaseUser` & `BaseRegisterDto`

```ts
// app-user.entity.ts
@Entity({ name: 'auth_users' })
export class AppUser extends BaseUser {
  @Column({ name: 'full_name', type: 'varchar', length: 120, nullable: true })
  public fullName!: string | null;
}

// app-register.dto.ts
export class AppRegisterDto extends BaseRegisterDto {
  @IsOptional()
  @IsString()
  public fullName?: string;
}
```

Pass `userEntity: AppUser`, `registerDto: AppRegisterDto`, and `hooks.onRegister` / `hooks.serializeUser` into `AuthKitModule.forRootAsync(...)`. Own your extra columns in host TypeORM migrations (see `example-app/src/database/migrations/`).

## 4. Custom `MailProvider`

Implement `MailProvider`:

```ts
export class CustomMailProvider implements MailProvider {
  async send(payload: SendMailPayload): Promise<void> {
    // send via your provider SDK
  }
}
```

Pass `mail: { provider: CustomMailProvider, from: 'no-reply@example.com', appName: 'MyApp' }` in options. Built-in providers: `SmtpMailProvider` (default), `SendGridMailProvider`, `ResendMailProvider`, `SesMailProvider`.

## 5. Worker Modes & Admin Seed
- **Worker modes:** `mail.worker`: `'inline'` (default), `'standalone'` (run a separate worker context like `example-app/src/worker.ts`), or `'off'` (producer-only).
- **Seed admin:** Call exported `seedAdmin(...)` or run `npm run seed:admin --workspace=example-app` with `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD`.

## 6. Upgrade Guide
- Always run TypeORM migrations (`AUTH_KIT_MIGRATIONS`) before starting a new version; never set `synchronize: true`.
- Check `CHANGELOG.md` before minor/major bumps for new required env vars or migration files.
