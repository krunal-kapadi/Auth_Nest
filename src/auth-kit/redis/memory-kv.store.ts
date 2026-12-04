import { Injectable } from '@nestjs/common';
import type { KeyValueStore } from './key-value-store.interface';

interface Entry<T> {
  value: T;
  expiresAt: number | null;
}

@Injectable()
export class MemoryKvStore implements KeyValueStore {
  private readonly strings = new Map<string, Entry<string>>();
  private readonly hashes = new Map<string, Entry<Record<string, string>>>();
  private readonly sets = new Map<string, Entry<Set<string>>>();

  constructor(private readonly prefix = 'ak:') { }

  private k(key: string): string {
    return `${this.prefix}${key}`;
  }

  private isExpired(expiresAt: number | null): boolean {
    return expiresAt !== null && Date.now() >= expiresAt;
  }

  private calcExpiry(ttlSeconds?: number): number | null {
    if (ttlSeconds === undefined || ttlSeconds <= 0) {
      return null;
    }
    return Date.now() + ttlSeconds * 1000;
  }

  async get(key: string): Promise<string | null> {
    const full = this.k(key);
    const entry = this.strings.get(full);
    if (!entry) {
      return null;
    }
    if (this.isExpired(entry.expiresAt)) {
      this.strings.delete(full);
      return null;
    }
    return Promise.resolve(entry.value);
  }

  async set(key: string, value: string, ttlSeconds?: number): Promise<void> {
    this.strings.set(this.k(key), {
      value,
      expiresAt: this.calcExpiry(ttlSeconds),
    });
    return Promise.resolve();
  }

  async del(key: string): Promise<void> {
    const full = this.k(key);
    this.strings.delete(full);
    this.hashes.delete(full);
    this.sets.delete(full);
    return Promise.resolve();
  }

  async incr(key: string, ttlSeconds?: number): Promise<number> {
    const full = this.k(key);
    const existing = this.strings.get(full);
    if (!existing || this.isExpired(existing.expiresAt)) {
      this.strings.set(full, {
        value: '1',
        expiresAt: this.calcExpiry(ttlSeconds),
      });
      return Promise.resolve(1);
    }

    const next = Number.parseInt(existing.value, 10) + 1;
    existing.value = String(next);
    return Promise.resolve(next);
  }

  async hgetall(key: string): Promise<Record<string, string>> {
    const full = this.k(key);
    const entry = this.hashes.get(full);
    if (!entry) {
      return Promise.resolve({});
    }
    if (this.isExpired(entry.expiresAt)) {
      this.hashes.delete(full);
      return Promise.resolve({});
    }
    return Promise.resolve({ ...entry.value });
  }

  async hset(key: string, data: Record<string, string>, ttlSeconds?: number): Promise<void> {
    const full = this.k(key);
    const existing = this.hashes.get(full);
    const current = existing && !this.isExpired(existing.expiresAt) ? existing.value : {};
    const expiresAt =
      ttlSeconds !== undefined ? this.calcExpiry(ttlSeconds) : (existing?.expiresAt ?? null);
    this.hashes.set(full, {
      value: { ...current, ...data },
      expiresAt,
    });
    return Promise.resolve();
  }

  async sadd(key: string, member: string, ttlSeconds?: number): Promise<void> {
    const full = this.k(key);
    const existing = this.sets.get(full);
    const set =
      existing && !this.isExpired(existing.expiresAt) ? existing.value : new Set<string>();
    set.add(member);
    const expiresAt =
      ttlSeconds !== undefined ? this.calcExpiry(ttlSeconds) : (existing?.expiresAt ?? null);
    this.sets.set(full, { value: set, expiresAt });
    return Promise.resolve();
  }

  async srem(key: string, member: string): Promise<void> {
    const full = this.k(key);
    const existing = this.sets.get(full);
    if (!existing || this.isExpired(existing.expiresAt)) {
      this.sets.delete(full);
      return Promise.resolve();
    }
    existing.value.delete(member);
    return Promise.resolve();
  }

  async smembers(key: string): Promise<string[]> {
    const full = this.k(key);
    const existing = this.sets.get(full);
    if (!existing) {
      return Promise.resolve([]);
    }
    if (this.isExpired(existing.expiresAt)) {
      this.sets.delete(full);
      return Promise.resolve([]);
    }
    return Promise.resolve(Array.from(existing.value));
  }

  async ping(): Promise<boolean> {
    return Promise.resolve(true);
  }
}
