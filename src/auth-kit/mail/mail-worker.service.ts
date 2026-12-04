import { Inject, Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { type Job, Worker } from 'bullmq';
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
export class MailWorkerService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(MailWorkerService.name);
  private worker: Worker<MailJobData> | null = null;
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
      return;
    }

    if (this.options.mail.worker === 'off') {
      this.logger.log('Mail worker mode is "off"; skipping worker startup');
      return;
    }

    this.bullConnection = this.redisHolder.client.duplicate({ maxRetriesPerRequest: null });
    this.worker = new Worker<MailJobData>(
      this.options.mail.queueName,
      async (job: Job<MailJobData>) => {
        await this.processorService.handle(job.data);
      },
      {
        connection: this.bullConnection,
      },
    );

    this.worker.on('failed', (job, err) => {
      this.logger.error(
        { jobId: job?.id, template: job?.data.template, err: err.message },
        'Mail job failed',
      );
    });
  }

  async onModuleDestroy(): Promise<void> {
    if (this.worker) {
      await this.worker.close();
    }
    if (this.bullConnection) {
      await this.bullConnection.quit();
    }
  }
}
