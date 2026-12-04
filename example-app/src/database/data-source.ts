import 'reflect-metadata';
import { DataSource } from 'typeorm';
import {
  AuthKitInit1700000000000,
  AuthKitLoginAttempts1700000004000,
  AuthKitNamingStrategy,
  AuthKitRefreshTokens1700000003000,
  AuthKitUsers1700000001000,
  LoginAttempt,
  RefreshToken,
  validateEnv,
} from '@myscope/nestjs-auth-kit';
import { AppUser } from '../users/app-user.entity';
import { AppUserAddFullName1700000002000 } from './migrations/1700000002000-app-user-full-name';

const env = validateEnv(process.env);

export const AppDataSource = new DataSource({
  type: 'postgres',
  url: env.DATABASE_URL,
  synchronize: false,
  namingStrategy: new AuthKitNamingStrategy(env.TABLE_PREFIX),
  entities: [AppUser, RefreshToken, LoginAttempt],
  migrations: [
    AuthKitInit1700000000000,
    AuthKitUsers1700000001000,
    AppUserAddFullName1700000002000,
    AuthKitRefreshTokens1700000003000,
    AuthKitLoginAttempts1700000004000,
  ],
});
