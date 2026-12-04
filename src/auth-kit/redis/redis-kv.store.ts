import type Redis from 'ioredis';
import type { KeyValueStore } from './key-value-store.interface';

export class RedisKvStore implements KeyValueStore {
  constructor(
    private readonly client: Redis,
    private readonly prefix = 'ak:',
  ) { }

  private k(key: string): string {
    return `${this.prefix}${key}`;
  }

  async get(key: string): Promise<string | null> {
    return this.client.get(this.k(key));
  }

  async set(key: string, value: string, ttlSeconds?: number): Promise<void> {
    const full = this.k(key);
    if (ttlSeconds !== undefined && ttlSeconds > 0) {
      await this.client.set(full, value, 'EX', ttlSeconds);
      return;
    }
    await this.client.set(full, value);
  }

  async del(key: string): Promise<void> {
    await this.client.del(this.k(key));
  }

  async incr(key: string, ttlSeconds?: number): Promise<number> {
    const full = this.k(key);
    const count = await this.client.incr(full);
    if (count === 1 && ttlSeconds !== undefined && ttlSeconds > 0) {
      await this.client.expire(full, ttlSeconds);
    }
    return count;
  }

  async hgetall(key: string): Promise<Record<string, string>> {
    return this.client.hgetall(this.k(key));
  }

  async hset(key: string, data: Record<string, string>, ttlSeconds?: number): Promise<void> {
    const full = this.k(key);
    if (Object.keys(data).length === 0) {
      return;
    }
    await this.client.hset(full, data);
    if (ttlSeconds !== undefined && ttlSeconds > 0) {
      await this.client.expire(full, ttlSeconds);
    }
  }

  async sadd(key: string, member: string, ttlSeconds?: number): Promise<void> {
    const full = this.k(key);
    await this.client.sadd(full, member);
    if (ttlSeconds !== undefined && ttlSeconds > 0) {
      await this.client.expire(full, ttlSeconds);
    }
  }

  async srem(key: string, member: string): Promise<void> {
    await this.client.srem(this.k(key), member);
  }

  async smembers(key: string): Promise<string[]> {
    return this.client.smembers(this.k(key));
  }

  async ping(): Promise<boolean> {
    const res: string = await this.client.ping();
    return res === 'PONG';
  }
}
