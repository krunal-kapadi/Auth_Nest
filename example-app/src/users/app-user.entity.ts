import { Column, Entity } from 'typeorm';
import { BaseUser } from '@myscope/nestjs-auth-kit';

@Entity({ name: 'auth_users' })
export class AppUser extends BaseUser {
  @Column({ name: 'full_name', type: 'varchar', length: 120, nullable: true })
  public fullName!: string | null;
}
