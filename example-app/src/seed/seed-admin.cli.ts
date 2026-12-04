import 'reflect-metadata';
import { seedAdmin } from '@myscope/nestjs-auth-kit';
import { AppDataSource } from '../database/data-source';
import { AppUser } from '../users/app-user.entity';

async function run(): Promise<void> {
  const args = new Set(process.argv.slice(2));
  const email = process.env['SEED_ADMIN_EMAIL'] ?? '';
  const password = process.env['SEED_ADMIN_PASSWORD'] ?? '';
  const allowInProduction = process.env['ALLOW_SEED_IN_PRODUCTION'] === 'true';

  await AppDataSource.initialize();
  try {
    const result = await seedAdmin({
      dataSource: AppDataSource,
      authKitOptions: {
        nodeEnv: (process.env['NODE_ENV'] as 'development' | 'test' | 'production' | undefined) ?? 'development',
        userEntity: AppUser,
        jwt: {
          issuer: process.env['JWT_ISSUER'] ?? 'auth-kit',
          audience: process.env['JWT_AUDIENCE'] ?? 'example-app',
        },
        otp: {
          pepper: process.env['OTP_PEPPER'] ?? 'seed-placeholder-pepper',
        },
      },
      email,
      password,
      resetPassword: args.has('--reset-password'),
      force: args.has('--force'),
      allowInProduction,
    });

    process.stdout.write(`Seed result: ${result.action} (${result.email})\n`);
  } finally {
    await AppDataSource.destroy();
  }
}

run().catch((err: unknown) => {
  process.stderr.write(`Seed failed: ${err instanceof Error ? err.message : String(err)}\n`);
  process.exit(1);
});
