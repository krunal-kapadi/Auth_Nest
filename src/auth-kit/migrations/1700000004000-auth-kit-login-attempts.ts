import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AuthKitLoginAttempts1700000004000 implements MigrationInterface {
  public readonly name = 'AuthKitLoginAttempts1700000004000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "auth_login_attempts" (
        "id" bigserial NOT NULL,
        "user_id" uuid,
        "identifier_hash" char(64) NOT NULL,
        "ip" inet,
        "success" boolean NOT NULL,
        "user_agent" varchar(512),
        "created_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_auth_login_attempts_id" PRIMARY KEY ("id"),
        CONSTRAINT "FK_auth_login_attempts_user_id" FOREIGN KEY ("user_id")
          REFERENCES "auth_users"("id") ON DELETE CASCADE
      )
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_auth_login_attempts_user_created"
      ON "auth_login_attempts" ("user_id", "created_at")
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_auth_login_attempts_ident_created"
      ON "auth_login_attempts" ("identifier_hash", "created_at")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_auth_login_attempts_ident_created"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_auth_login_attempts_user_created"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "auth_login_attempts"`);
  }
}
