import { mergeWithDefaults } from '../auth-kit.options';
import { AuthErrorCode } from '../errors/auth-error-code.enum';
import { AuthException } from '../errors/auth.exception';
import { PasswordPolicyService } from './password-policy.service';

describe('PasswordPolicyService', () => {
  const makeService = (overrides?: Parameters<typeof mergeWithDefaults>[0]['password']) =>
    new PasswordPolicyService(
      mergeWithDefaults({
        jwt: {
          issuer: 'auth-kit',
          audience: 'app',
          accessSecret: 'a'.repeat(32),
          refreshSecret: 'b'.repeat(32),
        },
        otp: { pepper: 'c'.repeat(16) },
        password: overrides,
      }),
    );

  it('accepts strong password with spaces and unicode without trimming', () => {
    const svc = makeService();
    expect(() => {
      svc.validate(' Passw0rd! café ');
    }).not.toThrow();
  });

  it('rejects short or weak passwords with AUTH_PASSWORD_WEAK', () => {
    const svc = makeService();
    try {
      svc.validate('weak');
      fail('Expected AuthException');
    } catch (err: unknown) {
      expect(err).toBeInstanceOf(AuthException);
      expect((err as AuthException).code).toBe(AuthErrorCode.AUTH_PASSWORD_WEAK);
    }
  });

  it('allows individually disabling complexity rules', () => {
    const svc = makeService({
      minLength: 10,
      requireUppercase: false,
      requireSpecial: false,
      requireDigit: false,
    });
    expect(() => {
      svc.validate('alllowercase');
    }).not.toThrow();
  });
});
