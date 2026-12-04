import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

export abstract class BaseUser {
  @PrimaryGeneratedColumn('uuid')
  public id!: string;

  @Column({ type: 'citext' })
  public email!: string;

  @Column({ type: 'varchar', length: 30, nullable: true })
  public username!: string | null;

  @Column({ type: 'varchar', length: 32, nullable: true })
  public phone!: string | null;

  @Column({ name: 'password_hash', type: 'varchar', length: 255 })
  public passwordHash!: string;

  @Column({ name: 'is_verified', type: 'boolean', default: false })
  public isVerified!: boolean;

  @Column({ name: 'verified_at', type: 'timestamptz', nullable: true })
  public verifiedAt!: Date | null;

  @Column({ name: 'password_changed_at', type: 'timestamptz', nullable: true })
  public passwordChangedAt!: Date | null;

  @Column({ name: 'token_version', type: 'int', default: 0 })
  public tokenVersion!: number;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  public createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  public updatedAt!: Date;

  @Column({ name: 'deleted_at', type: 'timestamptz', nullable: true })
  public deletedAt!: Date | null;
}

@Entity({ name: 'auth_users' })
export class DefaultUser extends BaseUser { }
