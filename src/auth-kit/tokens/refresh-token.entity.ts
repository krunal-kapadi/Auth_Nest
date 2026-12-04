import { Column, CreateDateColumn, Entity, Index, PrimaryColumn } from 'typeorm';

@Entity({ name: 'auth_refresh_tokens' })
@Index('IDX_auth_refresh_tokens_user_revoked', ['userId', 'revokedAt'])
@Index('IDX_auth_refresh_tokens_family_id', ['familyId'])
@Index('IDX_auth_refresh_tokens_expires_at', ['expiresAt'])
export class RefreshToken {
  @PrimaryColumn('uuid')
  public id!: string;

  @Column({ name: 'user_id', type: 'uuid' })
  public userId!: string;

  @Column({ name: 'family_id', type: 'uuid' })
  public familyId!: string;

  @Column({ name: 'token_hash', type: 'char', length: 64, unique: true })
  public tokenHash!: string;

  @Column({ name: 'replaced_by', type: 'uuid', nullable: true })
  public replacedBy!: string | null;

  @Column({ name: 'rotated_at', type: 'timestamptz', nullable: true })
  public rotatedAt!: Date | null;

  @Column({ name: 'user_agent', type: 'varchar', length: 512, nullable: true })
  public userAgent!: string | null;

  @Column({ type: 'inet', nullable: true })
  public ip!: string | null;

  @Column({ name: 'device_fingerprint', type: 'varchar', length: 128, nullable: true })
  public deviceFingerprint!: string | null;

  @Column({ name: 'expires_at', type: 'timestamptz' })
  public expiresAt!: Date;

  @Column({ name: 'revoked_at', type: 'timestamptz', nullable: true })
  public revokedAt!: Date | null;

  @Column({ name: 'revoked_reason', type: 'varchar', length: 64, nullable: true })
  public revokedReason!: string | null;

  @Column({ name: 'last_used_at', type: 'timestamptz', nullable: true })
  public lastUsedAt!: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  public createdAt!: Date;
}
