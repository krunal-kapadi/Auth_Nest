import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { LoggerModule } from 'nestjs-pino';
import {
  AuthKitInit1700000000000,
  AuthKitLoginAttempts1700000004000,
  AuthKitModule,
  AuthKitNamingStrategy,
  AuthKitRefreshTokens1700000003000,
  AuthKitUsers1700000001000,
  createPinoParams,
  LoginAttempt,
  RefreshToken,
  type ValidatedEnv,
  validateEnv,
} from '@myscope/nestjs-auth-kit';
import { AppUserAddFullName1700000002000 } from './database/migrations/1700000002000-app-user-full-name';
import { AppRegisterDto } from './users/app-register.dto';
import { AppUser } from './users/app-user.entity';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate: validateEnv,
    }),
    LoggerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<ValidatedEnv, true>) =>
        createPinoParams(config.get('LOG_LEVEL', { infer: true })),
    }),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<ValidatedEnv, true>) => ({
        type: 'postgres',
        url: config.get('DATABASE_URL', { infer: true }),
        synchronize: false,
        namingStrategy: new AuthKitNamingStrategy(config.get('TABLE_PREFIX', { infer: true })),
        entities: [AppUser, RefreshToken, LoginAttempt],
        migrations: [
          AuthKitInit1700000000000,
          AuthKitUsers1700000001000,
          AppUserAddFullName1700000002000,
          AuthKitRefreshTokens1700000003000,
          AuthKitLoginAttempts1700000004000,
        ],
      }),
    }),
    AuthKitModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<ValidatedEnv, true>) => {
        const mailHost = config.get('MAIL_HOST', { infer: true });
        return {
          nodeEnv: config.get('NODE_ENV', { infer: true }),
          tablePrefix: config.get('TABLE_PREFIX', { infer: true }),
          userEntity: AppUser,
          registerDto: AppRegisterDto,
          loginIdentifier: config.get('LOGIN_IDENTIFIER', { infer: true }),
          jwt: {
            alg: config.get('JWT_ALG', { infer: true }),
            accessSecret: config.get('JWT_ACCESS_SECRET', { infer: true }),
            refreshSecret: config.get('JWT_REFRESH_SECRET', { infer: true }),
            accessTtl: config.get('JWT_ACCESS_TTL', { infer: true }),
            refreshTtl: config.get('JWT_REFRESH_TTL', { infer: true }),
            issuer: config.get('JWT_ISSUER', { infer: true }),
            audience: config.get('JWT_AUDIENCE', { infer: true }),
          },
          delivery: {
            mode: config.get('TOKEN_DELIVERY', { infer: true }),
          },
          otp: {
            pepper: config.get('OTP_PEPPER', { infer: true }),
          },
          mail: {
            from: config.get('MAIL_FROM', { infer: true }),
            appName: config.get('APP_NAME', { infer: true }),
            worker: config.get('MAIL_WORKER_MODE', { infer: true }),
            smtp: mailHost
              ? {
                host: mailHost,
                port: config.get('MAIL_PORT', { infer: true }),
                secure: config.get('MAIL_SECURE', { infer: true }),
                user: config.get('MAIL_USER', { infer: true }),
                pass: config.get('MAIL_PASS', { infer: true }),
              }
              : undefined,
          },
          redis: {
            url: config.get('REDIS_URL', { infer: true }),
            fallback: config.get('REDIS_FALLBACK', { infer: true }),
          },
          hooks: {
            onRegister: (user, dto) => {
              (user as AppUser).fullName = (dto as AppRegisterDto).fullName ?? null;
            },
            serializeUser: (user) => ({
              fullName: (user as AppUser).fullName,
            }),
          },
          swagger: {
            enabled: config.get('SWAGGER_ENABLED', { infer: true }),
          },
          logging: {
            level: config.get('LOG_LEVEL', { infer: true }),
          },
        };
      },
    }),
  ],
})
export class AppModule { }
