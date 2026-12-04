import { Inject, Injectable } from '@nestjs/common';
import { IsNull, type EntityManager, type Repository } from 'typeorm';
import { AUTH_KIT_OPTIONS, AUTH_USER_REPOSITORY } from '../auth-kit.constants';
import type { LoginIdentifier, ResolvedAuthKitOptions } from '../auth-kit.options';
import type { BaseUser } from './base-user.entity';

export interface UserProfile {
  id: string;
  email: string;
  username: string | null;
  phone: string | null;
  isVerified: boolean;
  verifiedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  [key: string]: unknown;
}

@Injectable()
export class UsersService {
  constructor(
    @Inject(AUTH_USER_REPOSITORY)
    private readonly userRepo: Repository<BaseUser>,
    @Inject(AUTH_KIT_OPTIONS)
    private readonly options: ResolvedAuthKitOptions,
  ) { }

  async findActiveById(id: string): Promise<BaseUser | null> {
    return this.userRepo.findOne({
      where: { id, deletedAt: IsNull() },
    });
  }

  async findByIdentifier(
    identifier: string,
    mode: LoginIdentifier = this.options.loginIdentifier,
  ): Promise<BaseUser | null> {
    const where =
      mode === 'email'
        ? { email: identifier, deletedAt: IsNull() }
        : mode === 'username'
          ? { username: identifier, deletedAt: IsNull() }
          : { phone: identifier, deletedAt: IsNull() };

    return this.userRepo.findOne({ where });
  }

  async findLatestByEmail(
    email: string,
    manager?: EntityManager,
  ): Promise<BaseUser | null> {
    const repo = manager ? manager.getRepository(this.userRepo.target) : this.userRepo;
    return repo.findOne({
      where: { email },
      order: { createdAt: 'DESC' },
    });
  }

  async existsActiveByEmail(email: string, manager?: EntityManager): Promise<boolean> {
    const repo = manager ? manager.getRepository(this.userRepo.target) : this.userRepo;
    return repo.exists({ where: { email, deletedAt: IsNull() } });
  }

  async existsActiveByUsername(username: string, manager?: EntityManager): Promise<boolean> {
    const repo = manager ? manager.getRepository(this.userRepo.target) : this.userRepo;
    return repo.exists({ where: { username, deletedAt: IsNull() } });
  }

  async existsActiveByPhone(phone: string, manager?: EntityManager): Promise<boolean> {
    const repo = manager ? manager.getRepository(this.userRepo.target) : this.userRepo;
    return repo.exists({ where: { phone, deletedAt: IsNull() } });
  }

  createEntity(
    data: Partial<BaseUser>,
    manager?: EntityManager,
  ): BaseUser {
    const repo = manager ? manager.getRepository(this.userRepo.target) : this.userRepo;
    return repo.create(data);
  }

  async save(user: BaseUser, manager?: EntityManager): Promise<BaseUser> {
    const repo = manager ? manager.getRepository(this.userRepo.target) : this.userRepo;
    return repo.save(user);
  }

  serialize(user: BaseUser): UserProfile {
    const base: UserProfile = {
      id: user.id,
      email: user.email,
      username: user.username,
      phone: user.phone,
      isVerified: user.isVerified,
      verifiedAt: user.verifiedAt,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    };

    if (this.options.hooks.serializeUser) {
      return {
        ...base,
        ...this.options.hooks.serializeUser(user),
      };
    }

    return base;
  }
}
