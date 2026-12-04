import { mergeWithDefaults } from '../auth-kit.options';
import { AuthErrorCode } from '../errors/auth-error-code.enum';
import { AuthException } from '../errors/auth.exception';
import { IdentifierNormalizer } from './identifier-normalizer.service';

describe('IdentifierNormalizer', () => {
  const normalizer = new IdentifierNormalizer(
    mergeWithDefaults({
      jwt: {
        issuer: 'auth-kit',
        audience: 'app',
        accessSecret: 'a'.repeat(32),
        refreshSecret: 'b'.repeat(32),
      },
      otp: { pepper: 'c'.repeat(16) },
      phone: { defaultCountry: 'IN' },
    }),
  );

  it('normalizes email with NFKC, trim, and lowercase', () => {
    expect(normalizer.normalizeEmail('  User.Name@Example.COM  ')).toBe('user.name@example.com');
  });

  it('normalizes valid username to lowercase and rejects invalid/reserved', () => {
    expect(normalizer.normalizeUsername('  John_Doe_01 ')).toBe('john_doe_01');
    expect(() => normalizer.normalizeUsername('ab')).toThrow(AuthException);
    expect(() => normalizer.normalizeUsername('bad-name')).toThrow(AuthException);
    try {
      normalizer.normalizeUsername('ADMIN');
      fail('Expected AuthException');
    } catch (err: unknown) {
      expect((err as AuthException).code).toBe(AuthErrorCode.AUTH_VALIDATION_FAILED);
    }
  });

  it('normalizes phone to E.164 with default country IN', () => {
    expect(normalizer.normalizePhone('9876543210')).toBe('+919876543210');
    expect(normalizer.normalizePhone('+14155552671')).toBe('+14155552671');
    expect(() => normalizer.normalizePhone('123')).toThrow(AuthException);
  });
});
