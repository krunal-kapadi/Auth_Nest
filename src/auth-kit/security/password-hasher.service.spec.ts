import { mergeWithDefaults } from '../auth-kit.options';
import { PasswordHasher } from './password-hasher.service';

describe('PasswordHasher', () => {
  const options = mergeWithDefaults({
    jwt: {
      issuer: 'auth-kit',
      audience: 'app',
      accessSecret: 'a'.repeat(32),
      refreshSecret: 'b'.repeat(32),
    },
    otp: { pepper: 'c'.repeat(16) },
    password: {
      hash: {
        memoryCost: 4096,
        timeCost: 2,
        parallelism: 1,
      },
    },
  });

  it('hashes with argon2id and verifies matching password', async () => {
    const hasher = new PasswordHasher(options);
    const hash = await hasher.hash('StrongP@ssw0rd! ');

    expect(hash.startsWith('$argon2id$')).toBe(true);
    expect(await hasher.verify(hash, 'StrongP@ssw0rd! ')).toBe(true);
    expect(await hasher.verify(hash, 'StrongP@ssw0rd!')).toBe(false);
  });

  it('executes dummy verification without throwing', async () => {
    const hasher = new PasswordHasher(options);
    await expect(hasher.verifyDummy('any-password')).resolves.toBeUndefined();
  });
});
