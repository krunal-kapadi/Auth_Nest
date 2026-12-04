import { Inject, Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DataSource, type EntityManager, IsNull, MoreThan, Not } from 'typeorm';
import { AUTH_KIT_OPTIONS, AUTH_KV_STORE } from '../auth-kit.constants';
import type { ResolvedAuthKitOptions } from '../auth-kit.options';
import { AuthErrorCode } from '../errors/auth-error-code.enum';
import { AuthException } from '../errors/auth.exception';
import type { KeyValueStore } from '../redis/key-value-store.interface';
import { RefreshToken } from '../tokens/refresh-token.entity';
import { TokenService } from '../tokens/token.service';
import type { BaseUser } from '../users/base-user.entity';
import { UsersService } from '../users/users.service';

export interface SessionMeta {
  userAgent?: string | null;
  ip?: string | null;
  deviceFingerprint?: string | null;
}

export interface IssuedSessionTokens {
  accessToken: string;
  refreshToken: string;
  expiresIn: string;
  sessionId: string;
  familyId: string;
  user: BaseUser;
}

export interface ActiveSessionInfo {
  id: string;
  familyId: string;
  userAgent: string | null;
  ip: string | null;
  lastUsedAt: Date | null;
  createdAt: Date;
  expiresAt: Date;
}

@Injectable()
export class SessionsService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly tokenService: TokenService,
    private readonly usersService: UsersService,
    @Inject(AUTH_KV_STORE)
    private readonly kv: KeyValueStore,
    @Inject(AUTH_KIT_OPTIONS)
    private readonly options: ResolvedAuthKitOptions,
  ) { }

  async createSession(user: BaseUser, meta: SessionMeta = {}): Promise<IssuedSessionTokens> {
    const sessionId = randomUUID();
    const familyId = randomUUID();

    const [access, refresh] = await Promise.all([
      this.tokenService.signAccessToken(user, sessionId),
      this.tokenService.signRefreshToken(user, sessionId, familyId),
    ]);

    await this.dataSource.transaction(async (manager) => {
      await this.enforceMaxSessions(user.id, manager);

      const repo = manager.getRepository(RefreshToken);
      const row = repo.create({
        id: sessionId,
        userId: user.id,
        familyId,
        tokenHash: refresh.tokenHash,
        replacedBy: null,
        rotatedAt: null,
        userAgent: meta.userAgent ?? null,
        ip: meta.ip ?? null,
        deviceFingerprint: meta.deviceFingerprint ?? null,
        expiresAt: refresh.expiresAt,
        revokedAt: null,
        revokedReason: null,
        lastUsedAt: new Date(),
      });
      await repo.save(row);
    });

    await this.kv.sadd(`sess:${user.id}`, familyId, this.refreshTtlSeconds(refresh.expiresAt));

    return {
      accessToken: access.accessToken,
      refreshToken: refresh.refreshToken,
      expiresIn: access.expiresIn,
      sessionId,
      familyId,
      user,
    };
  }

  async rotateRefreshToken(
    rawRefreshToken: string,
    meta: SessionMeta = {},
  ): Promise<IssuedSessionTokens> {
    const payload = await this.tokenService.verifyRefreshToken(rawRefreshToken);
    const tokenHash = this.tokenService.hashRefreshToken(rawRefreshToken);
    const now = new Date();

    const result = await this.dataSource.transaction(async (manager) => {
      const repo = manager.getRepository(RefreshToken);
      const existing = await repo.findOne({
        where: { tokenHash },
        lock: { mode: 'pessimistic_write' },
      });

      if (!existing) {
        throw new AuthException(AuthErrorCode.AUTH_REFRESH_INVALID, {
          message: 'Refresh token is invalid',
        });
      }

      if (existing.revokedAt !== null || existing.replacedBy !== null) {
        const graceMs = this.options.tokens.refreshGraceSeconds * 1000;
        const withinGrace =
          existing.replacedBy !== null &&
          existing.rotatedAt !== null &&
          graceMs > 0 &&
          now.getTime() - existing.rotatedAt.getTime() <= graceMs;

        if (withinGrace) {
          throw new AuthException(AuthErrorCode.AUTH_REFRESH_INVALID, {
            message: 'Refresh token was already rotated; please retry with the latest token',
          });
        }

        await this.revokeFamily(existing.familyId, 'reuse_detected', now, manager);
        await this.kv.srem(`sess:${existing.userId}`, existing.familyId);
        throw new AuthException(AuthErrorCode.AUTH_REFRESH_REUSED, {
          message: 'Refresh token reuse detected; session family revoked',
        });
      }

      if (existing.expiresAt.getTime() <= now.getTime()) {
        throw new AuthException(AuthErrorCode.AUTH_REFRESH_INVALID, {
          message: 'Refresh token has expired',
        });
      }

      const user = await this.usersService.findActiveById(existing.userId);
      if (!user || user.tokenVersion !== payload.tv) {
        throw new AuthException(AuthErrorCode.AUTH_REFRESH_INVALID, {
          message: 'Session is no longer valid',
        });
      }

      const newSessionId = randomUUID();
      const [access, refresh] = await Promise.all([
        this.tokenService.signAccessToken(user, newSessionId),
        this.tokenService.signRefreshToken(user, newSessionId, existing.familyId),
      ]);

      existing.replacedBy = newSessionId;
      existing.rotatedAt = now;
      existing.revokedAt = now;
      existing.revokedReason = 'rotated';
      existing.lastUsedAt = now;
      await repo.save(existing);

      const successor = repo.create({
        id: newSessionId,
        userId: user.id,
        familyId: existing.familyId,
        tokenHash: refresh.tokenHash,
        replacedBy: null,
        rotatedAt: null,
        userAgent: meta.userAgent ?? existing.userAgent,
        ip: meta.ip ?? existing.ip,
        deviceFingerprint: existing.deviceFingerprint,
        expiresAt: refresh.expiresAt,
        revokedAt: null,
        revokedReason: null,
        lastUsedAt: now,
      });
      await repo.save(successor);

      return {
        accessToken: access.accessToken,
        refreshToken: refresh.refreshToken,
        expiresIn: access.expiresIn,
        sessionId: newSessionId,
        familyId: existing.familyId,
        user,
      };
    });

    return result;
  }

  async listActiveSessions(userId: string): Promise<ActiveSessionInfo[]> {
    const repo = this.dataSource.getRepository(RefreshToken);
    const rows = await repo.find({
      where: {
        userId,
        revokedAt: IsNull(),
        expiresAt: MoreThan(new Date()),
      },
      order: { createdAt: 'DESC' },
    });

    return rows.map((row) => ({
      id: row.id,
      familyId: row.familyId,
      userAgent: row.userAgent,
      ip: row.ip,
      lastUsedAt: row.lastUsedAt,
      createdAt: row.createdAt,
      expiresAt: row.expiresAt,
    }));
  }

  async revokeSessionById(userId: string, sessionId: string): Promise<void> {
    const repo = this.dataSource.getRepository(RefreshToken);
    const target = await repo.findOne({
      where: [
        { id: sessionId, userId, revokedAt: IsNull() },
        { familyId: sessionId, userId, revokedAt: IsNull() },
      ],
    });

    if (!target) {
      throw new AuthException(AuthErrorCode.AUTH_SESSION_NOT_FOUND, {
        message: 'Session not found',
      });
    }

    await this.revokeFamily(target.familyId, 'user_revoked', new Date());
    await this.kv.srem(`sess:${userId}`, target.familyId);
  }

  async revokeAllSessions(userId: string, reason = 'logout_all'): Promise<void> {
    const repo = this.dataSource.getRepository(RefreshToken);
    await repo.update(
      { userId, revokedAt: IsNull() },
      { revokedAt: new Date(), revokedReason: reason },
    );
    await this.kv.del(`sess:${userId}`);
  }

  async revokeOtherSessions(
    userId: string,
    currentSessionId?: string,
    reason = 'other_sessions_revoked',
  ): Promise<void> {
    if (!currentSessionId) {
      await this.revokeAllSessions(userId, reason);
      return;
    }

    const repo = this.dataSource.getRepository(RefreshToken);
    const current = await repo.findOne({
      where: { id: currentSessionId, userId, revokedAt: IsNull() },
    });

    if (!current) {
      await this.revokeAllSessions(userId, reason);
      return;
    }

    await repo.update(
      { userId, familyId: Not(current.familyId), revokedAt: IsNull() },
      { revokedAt: new Date(), revokedReason: reason },
    );

    const members = await this.kv.smembers(`sess:${userId}`);
    for (const familyId of members) {
      if (familyId !== current.familyId) {
        await this.kv.srem(`sess:${userId}`, familyId);
      }
    }
  }

  private async enforceMaxSessions(userId: string, manager: EntityManager): Promise<void> {
    const max = this.options.sessions.maxActivePerUser;
    if (max <= 0) {
      return;
    }

    const repo = manager.getRepository(RefreshToken);
    const active = await repo.find({
      where: {
        userId,
        revokedAt: IsNull(),
        expiresAt: MoreThan(new Date()),
      },
      order: { createdAt: 'ASC' },
    });

    const uniqueFamilies: string[] = [];
    for (const row of active) {
      if (!uniqueFamilies.includes(row.familyId)) {
        uniqueFamilies.push(row.familyId);
      }
    }

    const overflow = uniqueFamilies.length - max + 1;
    if (overflow <= 0) {
      return;
    }

    const now = new Date();
    for (let i = 0; i < overflow; i += 1) {
      const oldestFamilyId = uniqueFamilies[i];
      if (oldestFamilyId) {
        await this.revokeFamily(oldestFamilyId, 'max_sessions_exceeded', now, manager);
        await this.kv.srem(`sess:${userId}`, oldestFamilyId);
      }
    }
  }

  private async revokeFamily(
    familyId: string,
    reason: string,
    now: Date,
    manager?: EntityManager,
  ): Promise<void> {
    const repo = manager
      ? manager.getRepository(RefreshToken)
      : this.dataSource.getRepository(RefreshToken);
    await repo.update(
      { familyId, revokedAt: IsNull() },
      { revokedAt: now, revokedReason: reason },
    );
  }

  private refreshTtlSeconds(expiresAt: Date): number {
    return Math.max(60, Math.floor((expiresAt.getTime() - Date.now()) / 1000));
  }
}
