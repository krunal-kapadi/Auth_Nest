import { Inject, Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { Queue } from 'bullmq';
import type Redis from 'ioredis';
import { AUTH_KIT_OPTIONS, AUTH_REDIS_CLIENT } from '../auth-kit.constants';
import type { ResolvedAuthKitOptions } from '../auth-kit.options';
import { MailProcessorService } from './mail-processor.service';
import type { MailJobData } from './mail.types';

interface RedisHolder {
  client: Redis;
  owned: boolean;
}

@Injectable()
export class MailQueueService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(MailQueueService.name);
  private queue: Queue<MailJobData> | null = null;
  private bullConnection: Redis | null = null;

  constructor(
    @Inject(AUTH_KIT_OPTIONS)
    private readonly options: ResolvedAuthKitOptions,
    @Inject(AUTH_REDIS_CLIENT)
    private readonly redisHolder: RedisHolder | null,
    private readonly processorService: MailProcessorService,
  ) { }

  onModuleInit(): void {
    if (!this.redisHolder) {
      this.logger.warn('Redis unavailable; MailQueueService running in inline direct mode');
      return;
    }

    this.bullConnection = this.redisHolder.client.duplicate({ maxRetriesPerRequest: null });
    this.queue = new Queue<MailJobData>(this.options.mail.queueName, {
      connection: this.bullConnection,
    });
  }

  getQueue(): Queue<MailJobData> | null {
    return this.queue;
  }

  async enqueue(data: MailJobData): Promise<void> {
    if (!this.queue) {
      await this.processorService.handle(data);
      return;
    }

    await this.queue.add(data.template, data, {
      attempts: this.options.mail.attempts,
      backoff: {
        type: 'exponential',
        delay: this.options.mail.backoffMs,
      },
      removeOnComplete: this.options.mail.removeOnComplete,
      removeOnFail: this.options.mail.removeOnFail,
    });
  }

  async onModuleDestroy(): Promise<void> {
    if (this.queue) {
      await this.queue.close();
    }
    if (this.bullConnection) {
      await this.bullConnection.quit();
    }
  }
}
