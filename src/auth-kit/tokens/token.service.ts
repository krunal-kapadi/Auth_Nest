import { Inject, Injectable } from '@nestjs/common';
import { JwtService, TokenExpiredError } from '@nestjs/jwt';
import { createHash, randomUUID } from 'node:crypto';
import { AUTH_KIT_OPTIONS, AUTH_KV_STORE } from '../auth-kit.constants';
import type { ResolvedAuthKitOptions } from '../auth-kit.options';
import { AuthErrorCode } from '../errors/auth-error-code.enum';
import { AuthException } from '../errors/auth.exception';
import type { KeyValueStore } from '../redis/key-value-store.interface';
import type { BaseUser } from '../users/base-user.entity';

export interface AccessTokenPayload {
  sub: string;
  sid: string;
  jti: string;
  tv: number;
  iss?: string;
  aud?: string;
  iat?: number;
  exp?: number;
}

export interface RefreshTokenPayload {
  sub: string;
  sid: string;
  fid: string;
  jti: string;
  tv: number;
  iss?: string;
  aud?: string;
  iat?: number;
  exp?: number;
}

export interface SignedAccessToken {
  accessToken: string;
  jti: string;
  sid: string;
  expiresIn: string;
}

export interface SignedRefreshToken {
  refreshToken: string;
  jti: string;
  sid: string;
  fid: string;
  tokenHash: string;
  expiresAt: Date;
}

@Injectable()
export class TokenService {
  constructor(
    private readonly jwtService: JwtService,
    @Inject(AUTH_KIT_OPTIONS)
    private readonly options: ResolvedAuthKitOptions,
  @Inject(AUTH_KV_STORE)
  private readonly kv: KeyValueStore,
  ) { }

  async signAccessToken(user: BaseUser, sessionId ?: string): Promise < SignedAccessToken > {
  if(!this.options.jwt.accessSecret) {
  throw new AuthException(AuthErrorCode.AUTH_INTERNAL_ERROR, {
    message: 'JWT access secret is not configured',
  });
}

const jti = randomUUID();
const sid = sessionId ?? randomUUID();

const payload: AccessTokenPayload = {
  sub: user.id,
  sid,
  jti,
  tv: user.tokenVersion,
};

const accessToken = await this.jwtService.signAsync(payload, {
  secret: this.options.jwt.accessSecret,
  expiresIn: this.options.jwt.accessTtl,
  issuer: this.options.jwt.issuer,
  audience: this.options.jwt.audience,
  algorithm: 'HS256',
});

return {
  accessToken,
  jti,
  sid,
  expiresIn: this.options.jwt.accessTtl,
};
  }

  async verifyAccessToken(token: string): Promise < AccessTokenPayload > {
  try {
    return await this.jwtService.verifyAsync<AccessTokenPayload>(token, {
      secret: this.options.jwt.accessSecret,
      issuer: this.options.jwt.issuer,
      audience: this.options.jwt.audience,
      algorithms: ['HS256'],
    });
  } catch(err: unknown) {
    if (err instanceof TokenExpiredError) {
      throw new AuthException(AuthErrorCode.AUTH_TOKEN_EXPIRED, {
        message: 'Access token has expired',
      });
    }
    throw new AuthException(AuthErrorCode.AUTH_TOKEN_INVALID, {
      message: 'Access token is invalid',
    });
  }
}

  async signRefreshToken(
  user: BaseUser,
  sessionId: string,
  familyId: string,
): Promise < SignedRefreshToken > {
  if(!this.options.jwt.refreshSecret) {
  throw new AuthException(AuthErrorCode.AUTH_INTERNAL_ERROR, {
    message: 'JWT refresh secret is not configured',
  });
}

const jti = randomUUID();
const payload: RefreshTokenPayload = {
  sub: user.id,
  sid: sessionId,
  fid: familyId,
  jti,
  tv: user.tokenVersion,
};

const refreshToken = await this.jwtService.signAsync(payload, {
  secret: this.options.jwt.refreshSecret,
  expiresIn: this.options.jwt.refreshTtl,
  issuer: this.options.jwt.issuer,
  audience: this.options.jwt.audience,
  algorithm: 'HS256',
});

const decoded: unknown = this.jwtService.decode(refreshToken);
const exp =
  typeof decoded === 'object' &&
    decoded !== null &&
    typeof (decoded as { exp?: unknown }).exp === 'number'
    ? (decoded as { exp: number }).exp
    : Math.floor(Date.now() / 1000) + 7 * 24 * 3600;

return {
  refreshToken,
  jti,
  sid: sessionId,
  fid: familyId,
  tokenHash: this.hashRefreshToken(refreshToken),
  expiresAt: new Date(exp * 1000),
};
  }

  async verifyRefreshToken(token: string): Promise < RefreshTokenPayload > {
  try {
    return await this.jwtService.verifyAsync<RefreshTokenPayload>(token, {
      secret: this.options.jwt.refreshSecret,
      issuer: this.options.jwt.issuer,
      audience: this.options.jwt.audience,
      algorithms: ['HS256'],
    });
  } catch {
    throw new AuthException(AuthErrorCode.AUTH_REFRESH_INVALID, {
      message: 'Refresh token is invalid or expired',
    });
  }
}

hashRefreshToken(rawToken: string): string {
  return createHash('sha256').update(rawToken).digest('hex');
}

  async blacklistAccessToken(jti: string, exp ?: number): Promise < void> {
  if(!this.options.features.accessBlacklist) {
  return;
}
const nowSec = Math.floor(Date.now() / 1000);
const ttlSeconds = exp ? Math.max(1, exp - nowSec) : 900;
await this.kv.set(`bl:${jti}`, '1', ttlSeconds);
  }

  async isAccessTokenBlacklisted(jti: string): Promise < boolean > {
  if(!this.options.features.accessBlacklist) {
  return false;
}
const val = await this.kv.get(`bl:${jti}`);
return val !== null;
  }
}
