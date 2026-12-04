import { JwtService } from '@nestjs/jwt';
import { mergeWithDefaults } from '../auth-kit.options';
import { AuthErrorCode } from '../errors/auth-error-code.enum';
import { AuthException } from '../errors/auth.exception';
import { MemoryKvStore } from '../redis/memory-kv.store';
import type { BaseUser } from '../users/base-user.entity';
import { TokenService } from './token.service';

describe('TokenService', () => {
  const options = mergeWithDefaults({
    jwt: {
      issuer: 'auth-kit',
      audience: 'app',
      accessSecret: 'a'.repeat(32),
      refreshSecret: 'b'.repeat(32),
      accessTtl: '15m',
    },
    otp: { pepper: 'c'.repeat(16) },
  });

  const user = {
    id: '550e8400-e29b-41d4-a716-446655440000',
    tokenVersion: 2,
  } as BaseUser;

  it('signs and verifies an access token', async () => {
    const service = new TokenService(new JwtService(), options, new MemoryKvStore('test:'));
    const signed = await service.signAccessToken(user);

    const payload = await service.verifyAccessToken(signed.accessToken);
    expect(payload.sub).toBe(user.id);
    expect(payload.tv).toBe(2);
    expect(payload.jti).toBe(signed.jti);
    expect(payload.sid).toBe(signed.sid);
  });

  it('throws AUTH_TOKEN_INVALID on tampered token', async () => {
    const service = new TokenService(new JwtService(), options, new MemoryKvStore('test:'));
    await expect(service.verifyAccessToken('invalid.jwt.token')).rejects.toMatchObject({
      code: AuthErrorCode.AUTH_TOKEN_INVALID,
    });
  });

  it('throws AUTH_TOKEN_EXPIRED on expired token', async () => {
    const expiredOpts = mergeWithDefaults({
      jwt: {
        issuer: 'auth-kit',
        audience: 'app',
        accessSecret: 'a'.repeat(32),
        refreshSecret: 'b'.repeat(32),
        accessTtl: '-1s',
      },
      otp: { pepper: 'c'.repeat(16) },
    });
    const service = new TokenService(new JwtService(), expiredOpts, new MemoryKvStore('test:'));
    const signed = await service.signAccessToken(user);

    try {
      await service.verifyAccessToken(signed.accessToken);
      fail('Expected AuthException');
    } catch (err: unknown) {
      expect(err).toBeInstanceOf(AuthException);
      expect((err as AuthException).code).toBe(AuthErrorCode.AUTH_TOKEN_EXPIRED);
    }
  });
});
