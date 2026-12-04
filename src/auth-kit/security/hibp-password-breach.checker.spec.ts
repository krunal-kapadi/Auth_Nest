import { createHash } from 'node:crypto';
import { mergeWithDefaults } from '../auth-kit.options';
import { AuthErrorCode } from '../errors/auth-error-code.enum';
import { HibpPasswordBreachChecker } from './hibp-password-breach.checker';

describe('HibpPasswordBreachChecker', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  const makeChecker = (failMode: 'open' | 'closed' = 'open') =>
    new HibpPasswordBreachChecker(
      mergeWithDefaults({
        jwt: {
          issuer: 'auth-kit',
          audience: 'app',
          accessSecret: 'a'.repeat(32),
          refreshSecret: 'b'.repeat(32),
        },
        otp: { pepper: 'c'.repeat(16) },
        features: { breachedPasswordCheck: true },
        hibp: { failMode, minBreachCount: 1, timeoutMs: 2000 },
      }),
    );

  it('rejects breached password using k-anonymity and Add-Padding header', async () => {
    const pw = 'Password123!';
    const sha1 = createHash('sha1').update(pw, 'utf8').digest('hex').toUpperCase();
    const prefix = sha1.slice(0, 5);
    const suffix = sha1.slice(5);

    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      text: () => Promise.resolve(`00000000000000000000000000000000000:2\n${suffix}:42\n`),
    });
    global.fetch = fetchMock;

    const checker = makeChecker('open');
    await expect(checker.assertNotBreached(pw)).rejects.toMatchObject({
      code: AuthErrorCode.AUTH_PASSWORD_BREACHED,
    });

    expect(fetchMock).toHaveBeenCalledWith(
      `https://api.pwnedpasswords.com/range/${prefix}`,
      expect.objectContaining({
        headers: expect.objectContaining({ 'Add-Padding': 'true' }) as Record<string, string>,
      }),
    );
  });

  it('fails open by default when HIBP is unreachable, and fails closed when configured', async () => {
    global.fetch = jest.fn().mockRejectedValue(new Error('Network down'));

    const openChecker = makeChecker('open');
    await expect(openChecker.assertNotBreached('SomeStrongP@ss1!')).resolves.toBeUndefined();

    const closedChecker = makeChecker('closed');
    await expect(closedChecker.assertNotBreached('SomeStrongP@ss1!')).rejects.toMatchObject({
      code: AuthErrorCode.AUTH_PASSWORD_BREACHED,
    });
  });
});
