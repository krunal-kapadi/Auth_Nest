import { mergeWithDefaults } from '../auth-kit.options';
import { validateAuthKitOptions, validateEnv } from './env.validation';

describe('env.validation', () => {
  const validEnv = {
    NODE_ENV: 'development',
    PORT: '3000',
    DATABASE_URL: 'postgres://user:pass@localhost:5432/db',
    REDIS_URL: 'redis://localhost:6379',
    JWT_ALG: 'HS256',
    JWT_ACCESS_SECRET: 'a'.repeat(32),
    JWT_REFRESH_SECRET: 'b'.repeat(32),
    JWT_ISSUER: 'auth-kit',
    JWT_AUDIENCE: 'app',
    OTP_PEPPER: 'c'.repeat(16),
  };

  it('validates a complete valid environment', () => {
    const parsed = validateEnv(validEnv);
    expect(parsed.PORT).toBe(3000);
    expect(parsed.TABLE_PREFIX).toBe('auth_');
    expect(parsed.LOGIN_IDENTIFIER).toBe('email');
  });

  it('fails fast when DATABASE_URL is missing', () => {
    const copy: Record<string, unknown> = { ...validEnv };
    delete copy['DATABASE_URL'];
    expect(() => validateEnv(copy)).toThrow(/Config validation error/);
  });

  it('fails when JWT_ACCESS_SECRET equals JWT_REFRESH_SECRET', () => {
    expect(() =>
      validateEnv({
        ...validEnv,
        JWT_REFRESH_SECRET: validEnv.JWT_ACCESS_SECRET,
      }),
    ).toThrow(/JWT_REFRESH_SECRET must differ/);
  });

  it('allows REDIS_FALLBACK=memory in non-production without REDIS_URL', () => {
    const copy: Record<string, unknown> = { ...validEnv, REDIS_FALLBACK: 'memory' };
    delete copy['REDIS_URL'];
    const parsed = validateEnv(copy);
    expect(parsed.REDIS_FALLBACK).toBe('memory');
  });

  it('forbids REDIS_FALLBACK=memory in production', () => {
    const copy: Record<string, unknown> = {
      ...validEnv,
      NODE_ENV: 'production',
      REDIS_FALLBACK: 'memory',
    };
    expect(() => validateEnv(copy)).toThrow(/Config validation error/);
  });

  it('validateAuthKitOptions rejects memory fallback in production', () => {
    const opts = mergeWithDefaults({
      nodeEnv: 'production',
      jwt: {
        issuer: 'auth-kit',
        audience: 'app',
        accessSecret: 'a'.repeat(32),
        refreshSecret: 'b'.repeat(32),
      },
      otp: { pepper: 'c'.repeat(16) },
      redis: { fallback: 'memory' },
    });

    expect(() => {
      validateAuthKitOptions(opts);
    }).toThrow(/forbidden in production/);
  });
});
