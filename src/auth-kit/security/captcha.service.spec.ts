import type { Request } from 'express';
import { mergeWithDefaults } from '../auth-kit.options';
import { AuthErrorCode } from '../errors/auth-error-code.enum';
import type { CaptchaVerifier } from './captcha-verifier.interface';
import { CaptchaService } from './captcha.service';

describe('CaptchaService', () => {
  const makeReq = (headers: Record<string, string> = {}, body: Record<string, unknown> = {}) =>
    ({
      headers,
      body,
      ip: '1.2.3.4',
    }) as unknown as Request;

  it('verifies captcha token and supports bypass header', async () => {
    const verifier: CaptchaVerifier = {
      verify: jest.fn().mockResolvedValue(true),
    };
    const options = mergeWithDefaults({
      jwt: {
        issuer: 'auth-kit',
        audience: 'app',
        accessSecret: 'a'.repeat(32),
        refreshSecret: 'b'.repeat(32),
      },
      otp: { pepper: 'c'.repeat(16) },
      features: { captcha: true },
      captcha: {
        routes: ['register'],
        bypassHeader: 'x-mobile-bypass',
        bypassToken: 'mobile-secret',
      },
    });

    const service = new CaptchaService(options, verifier);

    // Missing token -> AUTH_CAPTCHA_FAILED
    await expect(service.verifyIfRequired('register', makeReq())).rejects.toMatchObject({
      code: AuthErrorCode.AUTH_CAPTCHA_FAILED,
    });

    // Bypass header skips verifier
    await expect(
      service.verifyIfRequired('register', makeReq({ 'x-mobile-bypass': 'mobile-secret' })),
    ).resolves.toBeUndefined();
    expect(verifier.verify).not.toHaveBeenCalled();

    // Valid token succeeds
    await expect(
      service.verifyIfRequired('register', makeReq({ 'x-captcha-token': 'tok-123' })),
    ).resolves.toBeUndefined();
    expect(verifier.verify).toHaveBeenCalledTimes(1);
  });

  it('fails closed when provider throws', async () => {
    const verifier: CaptchaVerifier = {
      verify: jest.fn().mockRejectedValue(new Error('Provider down')),
    };
    const options = mergeWithDefaults({
      jwt: {
        issuer: 'auth-kit',
        audience: 'app',
        accessSecret: 'a'.repeat(32),
        refreshSecret: 'b'.repeat(32),
      },
      otp: { pepper: 'c'.repeat(16) },
      features: { captcha: true },
      captcha: { routes: ['register'], failMode: 'closed' },
    });

    const service = new CaptchaService(options, verifier);
    await expect(
      service.verifyIfRequired('register', makeReq({ 'x-captcha-token': 'tok-123' })),
    ).rejects.toMatchObject({
      code: AuthErrorCode.AUTH_CAPTCHA_FAILED,
    });
  });
});
