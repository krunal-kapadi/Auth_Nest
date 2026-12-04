import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AppUserAddFullName1700000002000 implements MigrationInterface {
  public readonly name = 'AppUserAddFullName1700000002000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "auth_users" ADD COLUMN IF NOT EXISTS "full_name" varchar(120)`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "auth_users" DROP COLUMN IF EXISTS "full_name"`);
  }
}
