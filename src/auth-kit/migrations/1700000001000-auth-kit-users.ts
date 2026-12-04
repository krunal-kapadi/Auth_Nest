import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AuthKitUsers1700000001000 implements MigrationInterface {
  public readonly name = 'AuthKitUsers1700000001000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "auth_users" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "email" citext NOT NULL,
        "username" varchar(30),
        "phone" varchar(32),
        "password_hash" varchar(255) NOT NULL,
        "is_verified" boolean NOT NULL DEFAULT false,
        "verified_at" timestamptz,
        "password_changed_at" timestamptz,
        "token_version" int NOT NULL DEFAULT 0,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        "deleted_at" timestamptz,
        CONSTRAINT "PK_auth_users_id" PRIMARY KEY ("id")
      )
    `);

    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "UQ_auth_users_email_active"
      ON "auth_users" ("email")
      WHERE "deleted_at" IS NULL
    `);

    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "UQ_auth_users_username_active"
      ON "auth_users" ("username")
      WHERE "username" IS NOT NULL AND "deleted_at" IS NULL
    `);

    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "UQ_auth_users_phone_active"
      ON "auth_users" ("phone")
      WHERE "phone" IS NOT NULL AND "deleted_at" IS NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "UQ_auth_users_phone_active"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "UQ_auth_users_username_active"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "UQ_auth_users_email_active"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "auth_users"`);
  }
}
