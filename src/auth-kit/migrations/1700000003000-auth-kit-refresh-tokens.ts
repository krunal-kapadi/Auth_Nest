import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AuthKitRefreshTokens1700000003000 implements MigrationInterface {
  public readonly name = 'AuthKitRefreshTokens1700000003000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "auth_refresh_tokens" (
        "id" uuid NOT NULL,
        "user_id" uuid NOT NULL,
        "family_id" uuid NOT NULL,
        "token_hash" char(64) NOT NULL,
        "replaced_by" uuid,
        "rotated_at" timestamptz,
        "user_agent" varchar(512),
        "ip" inet,
        "device_fingerprint" varchar(128),
        "expires_at" timestamptz NOT NULL,
        "revoked_at" timestamptz,
        "revoked_reason" varchar(64),
        "last_used_at" timestamptz,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_auth_refresh_tokens_id" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_auth_refresh_tokens_token_hash" UNIQUE ("token_hash"),
        CONSTRAINT "FK_auth_refresh_tokens_user_id" FOREIGN KEY ("user_id")
          REFERENCES "auth_users"("id") ON DELETE CASCADE
      )
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_auth_refresh_tokens_user_revoked"
      ON "auth_refresh_tokens" ("user_id", "revoked_at")
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_auth_refresh_tokens_family_id"
      ON "auth_refresh_tokens" ("family_id")
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_auth_refresh_tokens_expires_at"
      ON "auth_refresh_tokens" ("expires_at")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_auth_refresh_tokens_expires_at"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_auth_refresh_tokens_family_id"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_auth_refresh_tokens_user_revoked"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "auth_refresh_tokens"`);
  }
}
