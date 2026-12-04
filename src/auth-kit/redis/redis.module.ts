import { Global, Inject, Logger, Module, type OnModuleDestroy } from '@nestjs/common';
import Redis from 'ioredis';
import { AUTH_KIT_OPTIONS, AUTH_KV_STORE, AUTH_REDIS_CLIENT } from '../auth-kit.constants';
import type { ResolvedAuthKitOptions } from '../auth-kit.options';
import type { KeyValueStore } from './key-value-store.interface';
import { MemoryKvStore } from './memory-kv.store';
import { RedisKvStore } from './redis-kv.store';

interface OwnedRedisClient {
  client: Redis;
  owned: boolean;
}

@Global()
@Module({
  providers: [
    {
      provide: AUTH_REDIS_CLIENT,
      inject: [AUTH_KIT_OPTIONS],
      useFactory: (options: ResolvedAuthKitOptions): OwnedRedisClient | null => {
        if (options.redis.client) {
          return { client: options.redis.client, owned: false };
        }
        if (options.redis.url) {
          return {
            client: new Redis(options.redis.url, {
              maxRetriesPerRequest: null,
              enableReadyCheck: true,
              lazyConnect: false,
            }),
            owned: true,
          };
        }
        return null;
      },
    },
    {
      provide: AUTH_KV_STORE,
      inject: [AUTH_KIT_OPTIONS, AUTH_REDIS_CLIENT],
      useFactory: (
        options: ResolvedAuthKitOptions,
        redisHolder: OwnedRedisClient | null,
      ): KeyValueStore => {
        const logger = new Logger('AuthKitRedisModule');
        if (redisHolder) {
          return new RedisKvStore(redisHolder.client, options.redis.keyPrefix);
        }
        if (options.nodeEnv !== 'production' && options.redis.fallback === 'memory') {
          logger.warn('Using in-memory KeyValueStore fallback (non-production only)');
          return new MemoryKvStore(options.redis.keyPrefix);
        }
        throw new Error('Redis client is required when fallback is disabled');
      },
    },
  ],
  exports: [AUTH_KV_STORE, AUTH_REDIS_CLIENT],
})
export class AuthKitRedisModule implements OnModuleDestroy {
  constructor(
    @Inject(AUTH_REDIS_CLIENT)
    private readonly redisHolder: OwnedRedisClient | null,
  ) { }

  async onModuleDestroy(): Promise<void> {
    if (this.redisHolder?.owned) {
      await this.redisHolder.client.quit();
    }
  }
}
