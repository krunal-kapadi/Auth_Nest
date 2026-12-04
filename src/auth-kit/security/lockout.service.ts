import { Inject, Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { DataSource } from 'typeorm';
import { AUTH_KIT_OPTIONS, AUTH_KV_STORE } from '../auth-kit.constants';
import type { ResolvedAuthKitOptions } from '../auth-kit.options';
import { AuthErrorCode } from '../errors/auth-error-code.enum';
import { AuthException } from '../errors/auth.exception';
import type { KeyValueStore } from '../redis/key-value-store.interface';
import { LoginAttempt } from './login-attempt.entity';

export interface LockoutCheckResult {
  retryAfterSeconds?: number;
}

@Injectable()
export class LockoutService {
  constructor(
    @Inject(AUTH_KV_STORE)
    private readonly kv: KeyValueStore,
    @Inject(AUTH_KIT_OPTIONS)
    private readonly options: ResolvedAuthKitOptions,
    private readonly dataSource: DataSource,
  ) { }

  hashIdentifier(identifier: string): string {
    return createHash('sha256').update(identifier).digest('hex');
  }

  async assertNotLocked(identifier: string, ip: string): Promise<void> {
    if (!this.options.features.lockout) {
      return;
    }

    const ipLock = await this.kv.get(this.ipLockKey(ip));
    if (ipLock !== null) {
      const retryAfter = this.remainingSeconds(ipLock, this.options.lockout.ipLockSeconds);
      throw new AuthException(AuthErrorCode.AUTH_RATE_LIMITED, {
        message: 'Too many failed attempts from this IP address',
        details: [{ retryAfterSeconds: retryAfter }],
      });
    }

    const identHash = this.hashIdentifier(identifier);
    const pairLock = await this.kv.get(this.pairLockKey(identHash, ip));
    if (pairLock !== null) {
      const retryAfter = this.remainingSeconds(pairLock, this.options.lockout.lockSeconds);
      throw new AuthException(AuthErrorCode.AUTH_ACCOUNT_LOCKED, {
        message: 'Account temporarily locked due to failed login attempts',
        details: [{ retryAfterSeconds: retryAfter }],
      });
    }
  }

  async requiresAdaptiveCaptcha(identifier: string): Promise<boolean> {
    if (!this.options.features.lockout) {
      return false;
    }
    const identHash = this.hashIdentifier(identifier);
    const flag = await this.kv.get(this.backstopFlagKey(identHash));
    return flag !== null;
  }

  async recordAttempt(params: {
    identifier: string;
    ip: string;
    userId: string | null;
    userAgent: string | null;
    success: boolean;
  }): Promise<void> {
    const identHash = this.hashIdentifier(params.identifier);

    await this.persistAttempt(params.userId, identHash, params.ip, params.success, params.userAgent);

    if (!this.options.features.lockout) {
      return;
    }

    if (params.success) {
      await this.kv.del(this.pairFailKey(identHash, params.ip));
      await this.kv.del(this.pairLockKey(identHash, params.ip));
      return;
    }

    const pairFails = await this.kv.incr(
      this.pairFailKey(identHash, params.ip),
      this.options.lockout.windowSeconds,
    );
    if (pairFails >= this.options.lockout.maxAttempts) {
      const unlockAt = String(Date.now() + this.options.lockout.lockSeconds * 1000);
      await this.kv.set(
        this.pairLockKey(identHash, params.ip),
        unlockAt,
        this.options.lockout.lockSeconds,
      );
    }

    const backstopFails = await this.kv.incr(
      this.backstopFailKey(identHash),
      this.options.lockout.identifierBackstopWindowSeconds,
    );
    if (backstopFails >= this.options.lockout.identifierBackstopMaxAttempts) {
      await this.kv.set(
        this.backstopFlagKey(identHash),
        '1',
        this.options.lockout.identifierBackstopWindowSeconds,
      );
    }

    const ipFails = await this.kv.incr(
      this.ipFailKey(params.ip),
      this.options.lockout.ipWindowSeconds,
    );
    if (ipFails >= this.options.lockout.ipMaxAttempts) {
      const unlockAt = String(Date.now() + this.options.lockout.ipLockSeconds * 1000);
      await this.kv.set(
        this.ipLockKey(params.ip),
        unlockAt,
        this.options.lockout.ipLockSeconds,
      );
    }
  }

  private async persistAttempt(
    userId: string | null,
    identifierHash: string,
    ip: string,
    success: boolean,
    userAgent: string | null,
  ): Promise<void> {
    try {
      const repo = this.dataSource.getRepository(LoginAttempt);
      await repo.save(
        repo.create({
          userId,
          identifierHash,
          ip: ip || null,
          success,
          userAgent,
        }),
      );
    } catch {
      // Login attempt audit insert should never block auth flow if table is not yet migrated in tests
    }
  }

  private remainingSeconds(unlockAtMsStr: string, fallbackSeconds: number): number {
    const unlockAt = Number.parseInt(unlockAtMsStr, 10);
    if (Number.isNaN(unlockAt)) {
      return fallbackSeconds;
    }
    return Math.max(1, Math.ceil((unlockAt - Date.now()) / 1000));
  }

  private pairFailKey(identHash: string, ip: string): string {
    return `lockout:pair:fail:${identHash}:${ip}`;
  }

  private pairLockKey(identHash: string, ip: string): string {
    return `lockout:pair:lock:${identHash}:${ip}`;
  }

  private backstopFailKey(identHash: string): string {
    return `lockout:ident:fail:${identHash}`;
  }

  private backstopFlagKey(identHash: string): string {
    return `lockout:ident:captcha:${identHash}`;
  }

  private ipFailKey(ip: string): string {
    return `lockout:ip:fail:${ip}`;
  }

  private ipLockKey(ip: string): string {
    return `lockout:ip:lock:${ip}`;
  }
}
