import { Inject, Injectable, Logger, Optional, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { Queue, Worker } from 'bullmq';
import type Redis from 'ioredis';
import { DataSource, LessThan } from 'typeorm';
import { AUTH_KIT_OPTIONS, AUTH_REDIS_CLIENT } from '../auth-kit.constants';
import type { ResolvedAuthKitOptions } from '../auth-kit.options';
import { LoginAttempt } from '../security/login-attempt.entity';
import type { AccountPurgeService } from '../users/account-purge.service';
import { RefreshToken } from './refresh-token.entity';

interface RedisHolder {
  client: Redis;
  owned: boolean;
}

const MAINTENANCE_QUEUE = 'auth-kit-maintenance';
const CLEANUP_JOB_NAME = 'cleanup-tokens';

@Injectable()
export class TokenCleanupService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(TokenCleanupService.name);
  private queue: Queue | null = null;
  private worker: Worker | null = null;
  private bullConnection: Redis | null = null;

  constructor(
    private readonly dataSource: DataSource,
    @Inject(AUTH_KIT_OPTIONS)
    private readonly options: ResolvedAuthKitOptions,
    @Inject(AUTH_REDIS_CLIENT)
    private readonly redisHolder: RedisHolder | null,
    @Optional()
    private readonly accountPurgeService?: AccountPurgeService,
  ) { }

  async onModuleInit(): Promise<void> {
    if (!this.redisHolder || this.options.mail.worker === 'off') {
      return;
    }

    this.bullConnection = this.redisHolder.client.duplicate({ maxRetriesPerRequest: null });
    this.queue = new Queue(MAINTENANCE_QUEUE, { connection: this.bullConnection });

    await this.queue.upsertJobScheduler(
      CLEANUP_JOB_NAME,
      { pattern: this.options.tokens.cleanupCron },
      { name: CLEANUP_JOB_NAME, data: {} },
    );

    this.worker = new Worker(
      MAINTENANCE_QUEUE,
      async () => {
        await this.cleanupExpiredAndRevoked();
        if (this.accountPurgeService) {
          await this.accountPurgeService.purgeExpiredDeletedAccounts();
        }
      },
      { connection: this.bullConnection },
    );
  }

  async cleanupExpiredAndRevoked(): Promise<number> {
    const repo = this.dataSource.getRepository(RefreshToken);
    const now = new Date();
    const revokedCutoff = new Date(
      now.getTime() - this.options.tokens.cleanupRetentionDays * 24 * 60 * 60 * 1000,
    );

    const expiredResult = await repo.delete({ expiresAt: LessThan(now) });
    const revokedResult = await repo.delete({ revokedAt: LessThan(revokedCutoff) });

    const attemptsCutoff = new Date(
      now.getTime() - this.options.lockout.attemptsRetentionDays * 24 * 60 * 60 * 1000,
    );
    try {
      await this.dataSource.getRepository(LoginAttempt).delete({
        createdAt: LessThan(attemptsCutoff),
      });
    } catch {
      // Ignore if login_attempts table is not present in minimal test setups
    }

    const total = (expiredResult.affected ?? 0) + (revokedResult.affected ?? 0);
    this.logger.debug({ deleted: total }, 'Cleaned up expired/revoked refresh tokens');
    return total;
  }

  async onModuleDestroy(): Promise<void> {
    if (this.worker) {
      await this.worker.close();
    }
    if (this.queue) {
      await this.queue.close();
    }
    if (this.bullConnection) {
      await this.bullConnection.quit();
    }
  }
}
