import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

@Entity({ name: 'auth_login_attempts' })
@Index('IDX_auth_login_attempts_user_created', ['userId', 'createdAt'])
@Index('IDX_auth_login_attempts_ident_created', ['identifierHash', 'createdAt'])
export class LoginAttempt {
  @PrimaryGeneratedColumn('increment', { type: 'bigint' })
  public id!: string;

  @Column({ name: 'user_id', type: 'uuid', nullable: true })
  public userId!: string | null;

  @Column({ name: 'identifier_hash', type: 'char', length: 64 })
  public identifierHash!: string;

  @Column({ type: 'inet', nullable: true })
  public ip!: string | null;

  @Column({ type: 'boolean' })
  public success!: boolean;

  @Column({ name: 'user_agent', type: 'varchar', length: 512, nullable: true })
  public userAgent!: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  public createdAt!: Date;
}
