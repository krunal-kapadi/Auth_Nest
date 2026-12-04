import type { DataSource, EntityManager } from 'typeorm';
import { type AuthKitOptions, mergeWithDefaults } from '../auth-kit.options';
import { IdentifierNormalizer } from '../security/identifier-normalizer.service';
import { PasswordHasher } from '../security/password-hasher.service';
import { PasswordPolicyService } from '../security/password-policy.service';
import { type BaseUser, DefaultUser } from '../users/base-user.entity';

export interface SeedAdminInput {
  dataSource: DataSource;
  authKitOptions: AuthKitOptions;
  email: string;
  password: string;
  resetPassword?: boolean;
  force?: boolean;
  allowInProduction?: boolean;
  onCreate?: (user: BaseUser, manager: EntityManager) => Promise<void> | void;
}

export interface SeedAdminResult {
  action: 'created' | 'updated' | 'noop';
  userId: string;
  email: string;
}

export async function seedAdmin(input: SeedAdminInput): Promise<SeedAdminResult> {
  const resolved = mergeWithDefaults(input.authKitOptions);

  if (resolved.nodeEnv === 'production' && !input.force && !input.allowInProduction) {
    throw new Error(
      'Refusing to run seedAdmin in production without --force or ALLOW_SEED_IN_PRODUCTION=true',
    );
  }

  if (!input.email || !input.password) {
    throw new Error('SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD are required');
  }

  const normalizer = new IdentifierNormalizer(resolved);
  const policy = new PasswordPolicyService(resolved);
  const hasher = new PasswordHasher(resolved);

  const email = normalizer.normalizeEmail(input.email);
  policy.validate(input.password);
  const passwordHash = await hasher.hash(input.password);

  const entity = resolved.userEntity ?? DefaultUser;

  return input.dataSource.transaction(async (manager) => {
    const repo = manager.getRepository(entity);
    const existing = await repo.findOne({ where: { email } });

    if (existing) {
      if (!input.resetPassword) {
        return { action: 'noop', userId: existing.id, email: existing.email };
      }
      existing.passwordHash = passwordHash;
      existing.passwordChangedAt = new Date();
      existing.tokenVersion += 1;
      existing.deletedAt = null;
      await repo.save(existing);
      return { action: 'updated', userId: existing.id, email: existing.email };
    }

    const user = repo.create({
      email,
      username: null,
      phone: null,
      passwordHash,
      isVerified: true,
      verifiedAt: new Date(),
      tokenVersion: 0,
    });

    if (input.onCreate) {
      await input.onCreate(user, manager);
    }

    const saved = await repo.save(user);
    return { action: 'created', userId: saved.id, email: saved.email };
  });
}
