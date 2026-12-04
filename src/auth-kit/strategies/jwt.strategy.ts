import { Inject, Injectable } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import type { Request } from 'express';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { AUTH_KIT_OPTIONS } from '../auth-kit.constants';
import type { ResolvedAuthKitOptions } from '../auth-kit.options';
import { AuthErrorCode } from '../errors/auth-error-code.enum';
import { AuthException } from '../errors/auth.exception';
import { type AccessTokenPayload, TokenService } from '../tokens/token.service';
import type { BaseUser } from '../users/base-user.entity';
import { UsersService } from '../users/users.service';

export interface AuthSessionContext {
  sessionId: string;
  jti: string;
  exp?: number;
}

export type AuthenticatedRequest = Request & {
  user?: BaseUser;
  authContext?: AuthSessionContext;
};

function extractCookieToken(req: Request, cookieName: string): string | null {
  const raw = req.headers.cookie;
  if (!raw) {
    return null;
  }
  const parts = raw.split(';');
  for (const part of parts) {
    const [name, ...rest] = part.trim().split('=');
    if (name === cookieName) {
      return decodeURIComponent(rest.join('='));
    }
  }
  return null;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, 'auth-kit-jwt') {
  constructor(
    @Inject(AUTH_KIT_OPTIONS)
    options: ResolvedAuthKitOptions,
    private readonly usersService: UsersService,
    private readonly tokenService: TokenService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromExtractors([
        ExtractJwt.fromAuthHeaderAsBearerToken(),
        (req: Request) => extractCookieToken(req, options.delivery.cookie.accessName),
      ]),
      ignoreExpiration: false,
      secretOrKey: options.jwt.accessSecret ?? '',
      issuer: options.jwt.issuer,
      audience: options.jwt.audience,
      algorithms: ['HS256'],
      passReqToCallback: true,
    });
  }

  async validate(req: AuthenticatedRequest, payload: AccessTokenPayload): Promise < BaseUser > {
      if(await this.tokenService.isAccessTokenBlacklisted(payload.jti)) {
      throw new AuthException(AuthErrorCode.AUTH_TOKEN_REVOKED, {
        message: 'Access token has been revoked',
      });
    }

    const user = await this.usersService.findActiveById(payload.sub);
    if (!user || user.tokenVersion !== payload.tv) {
      throw new AuthException(AuthErrorCode.AUTH_TOKEN_REVOKED, {
        message: 'Token has been revoked or user no longer exists',
      });
    }

    req.authContext = {
      sessionId: payload.sid,
      jti: payload.jti,
      exp: payload.exp,
    };

    return user;
  }
}
