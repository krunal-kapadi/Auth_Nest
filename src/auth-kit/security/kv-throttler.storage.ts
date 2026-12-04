import { Inject, Injectable } from '@nestjs/common';
import type { ThrottlerStorage } from '@nestjs/throttler';
import { AUTH_KV_STORE } from '../auth-kit.constants';
import type { KeyValueStore } from '../redis/key-value-store.interface';

export interface ThrottlerStorageRecord {
  totalHits: number;
  timeToExpire: number;
  isBlocked: boolean;
  timeToBlockExpire: number;
}

@Injectable()
export class KvThrottlerStorage implements ThrottlerStorage {
  constructor(
    @Inject(AUTH_KV_STORE)
    private readonly kv: KeyValueStore,
  ) { }

  async increment(
    key: string,
    ttl: number,
    limit: number,
    blockDuration: number,
    throttlerName: string,
  ): Promise<ThrottlerStorageRecord> {
    const ttlSeconds = Math.max(1, Math.ceil(ttl / 1000));
    const blockSeconds = Math.max(1, Math.ceil(blockDuration / 1000));
    const hitKey = `throttle:hit:${throttlerName}:${key}`;
    const blockKey = `throttle:blk:${throttlerName}:${key}`;

    const blockedUntil = await this.kv.get(blockKey);
    if (blockedUntil !== null) {
      const remainingMs = Math.max(0, Number.parseInt(blockedUntil, 10) - Date.now());
      return {
        totalHits: limit + 1,
        timeToExpire: ttlSeconds * 1000,
        isBlocked: true,
        timeToBlockExpire: remainingMs,
      };
    }

    const totalHits = await this.kv.incr(hitKey, ttlSeconds);
    if (totalHits > limit && blockDuration > 0) {
      const until = String(Date.now() + blockSeconds * 1000);
      await this.kv.set(blockKey, until, blockSeconds);
      return {
        totalHits,
        timeToExpire: ttlSeconds * 1000,
        isBlocked: true,
        timeToBlockExpire: blockSeconds * 1000,
      };
    }

    return {
      totalHits,
      timeToExpire: ttlSeconds * 1000,
      isBlocked: false,
      timeToBlockExpire: 0,
    };
  }
}
