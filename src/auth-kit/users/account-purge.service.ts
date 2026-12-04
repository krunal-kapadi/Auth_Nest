import { Inject, Injectable, Logger } from '@nestjs/common';
import { LessThan, Like, Not, type Repository } from 'typeorm';
import { AUTH_KIT_OPTIONS, AUTH_USER_REPOSITORY } from '../auth-kit.constants';
import type { ResolvedAuthKitOptions } from '../auth-kit.options';
import type { BaseUser } from './base-user.entity';

const PURGE_BATCH_SIZE = 100;

@Injectable()
export class AccountPurgeService {
  private readonly logger = new Logger(AccountPurgeService.name);

  constructor(
    @Inject(AUTH_USER_REPOSITORY)
    private readonly userRepo: Repository<BaseUser>,
    @Inject(AUTH_KIT_OPTIONS)
    private readonly options: ResolvedAuthKitOptions,
  ) { }

  async purgeExpiredDeletedAccounts(): Promise<number> {
    const graceMs = this.options.accountDeletion.reRegisterGraceDays * 24 * 60 * 60 * 1000;
    const cutoff = new Date(Date.now() - graceMs);
    let totalPurged = 0;

    for (; ;) {
      const batch = await this.userRepo.find({
        where: {
          deletedAt: LessThan(cutoff),
          email: Not(Like('deleted-%@anonymized.local')),
        },
        take: PURGE_BATCH_SIZE,
      });

      if (batch.length === 0) {
        break;
      }

      for (const user of batch) {
        user.email = `deleted-${user.id}@anonymized.local`;
        user.username = null;
        user.phone = null;
        user.passwordHash = '';
        user.tokenVersion += 1;
      }

      await this.userRepo.save(batch);
      totalPurged += batch.length;

      if (batch.length < PURGE_BATCH_SIZE) {
        break;
      }
    }

    if (totalPurged > 0) {
      this.logger.log({ anonymized: totalPurged }, 'Anonymized expired soft-deleted accounts');
    }

    return totalPurged;
  }
}
